package main

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

func nonempty(values ...string) bool {
	return len(values) > 0 && !slices.ContainsFunc(values, func(s string) bool { return strings.TrimSpace(s) == "" })
}

func (a alternative) valid(d recipe) bool {
	return nonempty(a.ID, a.Name, a.Alias, a.Reason, a.Adjust, a.Flavor) && a.ID != d.ID && a.Time > 0 &&
		nonempty(a.Steps...) && a.To.valid(false) && a.To.Name != a.From &&
		slices.ContainsFunc(d.Needs, func(i ingredient) bool { return i.Name == a.From })
}

func (d recipe) matches(r request) bool {
	f := r.Filters
	// The preview tags 香菇炒青菜 as 清淡 while its tasting note reads 鲜香清爽.
	flavor := strings.Contains(d.Flavor, f.Flavor) || d.ID == "greens" && f.Flavor == "清淡"
	if d.Servings != r.Servings || (f.Limit > 0 && d.Time > f.Limit) ||
		(f.Cuisine != "" && d.Cuisine != f.Cuisine) || (f.Level != "" && d.Level != f.Level) ||
		!flavor {
		return false
	}
	for _, need := range d.Needs {
		for _, item := range r.Stock {
			if item.Name == need.Name && item.main() {
				return true
			}
		}
	}
	return false
}

// A recipe using the only available frozen stock must explain how to handle it.
func needsThawing(need ingredient, stock []ingredient) bool {
	if need.State != "" {
		return need.State == "冷冻"
	}
	frozen := false
	for _, item := range stock {
		if item.Name != need.Name || !item.main() {
			continue
		}
		if item.State != "冷冻" {
			return false
		}
		frozen = true
	}
	return frozen
}

func (d *recipe) validate(r request) string {
	if !nonempty(d.ID, d.Name, d.Alias, d.Flavor) || d.Time <= 0 || d.Servings <= 0 ||
		!slices.Contains(cuisines, d.Cuisine) || !slices.Contains(levels, d.Level) {
		return "invalid_recipe"
	}
	if !nonempty(d.Steps...) {
		return "invalid_steps"
	}
	if len(d.Needs) == 0 {
		return "invalid_ingredient"
	}
	for index := range d.Needs {
		item := &d.Needs[index]
		item.Name = canonical(item.Name)
		if !item.valid(false) {
			return "invalid_ingredient"
		}
		if needsThawing(*item, r.Stock) && !strings.Contains(strings.Join(d.Steps, ""), "解冻") {
			return "missing_thaw_step"
		}
	}
	if !d.matches(r) {
		return "unmatched_recipe"
	}
	if a := d.Alternative; a != nil {
		a.From = canonical(a.From)
		a.To.Name = canonical(a.To.Name)
		if !a.valid(*d) || needsThawing(a.To, r.Stock) && !strings.Contains(strings.Join(a.Steps, ""), "解冻") {
			return "invalid_alternative"
		}
	}
	return ""
}

// Titles, ingredient order and seasoning changes don't distinguish recipes.
func (d recipe) signature() string {
	var mains []string
	for _, item := range d.Needs {
		if item.main() {
			mains = append(mains, item.Name)
		}
	}
	slices.Sort(mains)
	method := strings.Join(strings.Fields(strings.Join(d.Steps, "")), "")
	key, _ := json.Marshal([]any{slices.Compact(mains), method})
	return string(key)
}

// Decode separately so one malformed candidate cannot invalidate its siblings.
func candidates(r request, raw []byte) ([]recipe, []string) {
	var rows []json.RawMessage
	if json.Unmarshal(raw, &rows) != nil || rows == nil {
		return nil, []string{"invalid_response"}
	}
	result := make([]recipe, 0, len(rows))
	issues := []string{}
	ids := map[string]bool{}
	seen := map[string]bool{}
	prefix := ""
	if r.Source == "deepseek" {
		prefix = "ai-" + strings.ToLower(rand.Text())
	}
	for index, row := range rows {
		var dish recipe
		if json.Unmarshal(row, &dish) != nil {
			issues = append(issues, fmt.Sprintf("recipes[%d].invalid_format", index))
			continue
		}
		if prefix != "" {
			dish.ID = fmt.Sprintf("%s-%d", prefix, index)
			for i := range dish.Needs {
				matchStock(&dish.Needs[i], r.Stock)
			}
			if !validIngredients(dish.Name, dish.Needs, dish.Steps, r.Stock) {
				issues = append(issues, fmt.Sprintf("recipes[%d].inconsistent_ingredients", index))
				continue
			}
			if !fitsTime(dish.Steps, dish.Time) {
				issues = append(issues, fmt.Sprintf("recipes[%d].invalid_duration", index))
				continue
			}
			if dish.Alternative != nil && !validReplacement(dish.Alternative, dish, r.Stock) {
				dish.Alternative = nil
			}
		}
		if reason := dish.validate(r); reason != "" {
			issues = append(issues, fmt.Sprintf("recipes[%d].%s", index, reason))
			continue
		}
		key := dish.signature()
		if ids[dish.ID] || seen[key] || dish.Alternative != nil && ids[dish.Alternative.ID] {
			issues = append(issues, fmt.Sprintf("recipes[%d].duplicate", index))
			continue
		}
		ids[dish.ID], seen[key] = true, true
		if dish.Alternative != nil {
			ids[dish.Alternative.ID] = true
		}
		result = append(result, dish)
	}
	if len(result) < 3 {
		issues = append(issues, "insufficient_recipes")
	}
	return result, issues
}
