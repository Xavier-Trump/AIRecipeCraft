package main

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

type request struct {
	Source    string       `json:"source,omitempty"`
	Recipe    *recipe      `json:"recipe,omitempty"`
	From      string       `json:"from,omitempty"`
	RequestID string       `json:"requestId"`
	Servings  int          `json:"servings"`
	Stock     []ingredient `json:"stock"`
	Filters   *filters     `json:"filters"`
}

type filters struct {
	Cuisine string `json:"cuisine"`
	Flavor  string `json:"flavor"`
	Level   string `json:"level"`
	Limit   int    `json:"limit"`
}

type ingredient struct {
	Name   string   `json:"name"`
	Amount *float64 `json:"amount"`
	Unit   string   `json:"unit"`
	State  string   `json:"state,omitempty"`
	Staple bool     `json:"staple,omitempty"`
}

type recipe struct {
	ID          string       `json:"id"`
	Name        string       `json:"name"`
	Alias       string       `json:"alias"`
	Time        int          `json:"time"`
	Servings    int          `json:"servings"`
	Cuisine     string       `json:"cuisine"`
	Flavor      string       `json:"flavor"`
	Level       string       `json:"level"`
	Needs       []ingredient `json:"needs"`
	Steps       []string     `json:"steps"`
	Alternative *alternative `json:"alternative,omitempty"`
}

type alternative struct {
	ID     string     `json:"id"`
	Name   string     `json:"name"`
	Alias  string     `json:"alias"`
	Time   int        `json:"time"`
	From   string     `json:"from"`
	To     ingredient `json:"to"`
	Reason string     `json:"reason"`
	Adjust string     `json:"adjust"`
	Flavor string     `json:"flavor"`
	Steps  []string   `json:"steps"`
}

var (
	cuisines   = []string{"中餐", "西餐", "日韩", "东南亚"}
	flavors    = []string{"辣", "甜", "咸", "酸", "清淡"}
	levels     = []string{"新手友好", "家常菜", "大厨级"}
	units      = []string{"个", "根", "瓣", "g", "kg", "mL", "L"}
	states     = []string{"", "新鲜", "冷冻", "熟食"}
	seasonings = strings.Fields("食用油 盐 生抽 老抽 酱油 蚝油 醋 料酒 糖 白糖 冰糖 胡椒 鸡精 味精 香料 辣椒粉 豆瓣酱 淀粉 清水")
)

func canonical(name string) string {
	name = strings.TrimSpace(name)
	switch name {
	case "西红柿":
		return "番茄"
	case "水":
		return "清水"
	case "油":
		return "食用油"
	}
	return name
}

func (i ingredient) main() bool {
	return !i.Staple && !slices.Contains(seasonings, i.Name) && (i.Amount == nil || *i.Amount > 0)
}

func (i ingredient) valid(stock bool) bool {
	if i.Name == "" || utf8.RuneCountInString(i.Name) > 30 || !slices.Contains(units, i.Unit) || !slices.Contains(states, i.State) {
		return false
	}
	seasoning := slices.Contains(seasonings, i.Name)
	if i.Staple {
		return stock && seasoning && i.Amount == nil && i.State == ""
	}
	if i.Amount == nil {
		return stock || seasoning && i.Name != "清水"
	}
	return *i.Amount > 0 || stock && *i.Amount == 0
}

// Normalize a freshly decoded request before comparing repeated submissions.
func (r *request) validate() string {
	if strings.TrimSpace(r.RequestID) == "" || len(r.RequestID) > 128 {
		return "requestId"
	}
	if r.Source != "" && r.Source != "fixture" && r.Source != "deepseek" {
		return "source"
	}
	if r.Recipe != nil || r.From != "" {
		d := r.Recipe
		if r.Source != "deepseek" || d == nil || d.Alternative != nil || d.Servings != r.Servings ||
			!nonempty(d.ID, d.Name, r.From, d.Alias, d.Flavor) || d.Time <= 0 || !nonempty(d.Steps...) ||
			!slices.Contains(cuisines, d.Cuisine) || !slices.Contains(levels, d.Level) ||
			!slices.ContainsFunc(d.Needs, func(i ingredient) bool { return i.Name == r.From && i.main() }) {
			return "recipe"
		}
		for _, row := range d.Needs {
			if !row.valid(false) {
				return "recipe.needs"
			}
		}
	}
	if r.Servings < 1 {
		return "servings"
	}
	f := r.Filters
	if f == nil {
		return "filters"
	}
	if f.Cuisine != "" && !slices.Contains(cuisines, f.Cuisine) {
		return "filters.cuisine"
	}
	if f.Flavor != "" && !slices.Contains(flavors, f.Flavor) {
		return "filters.flavor"
	}
	if f.Level != "" && !slices.Contains(levels, f.Level) {
		return "filters.level"
	}
	if f.Limit < 0 {
		return "filters.limit"
	}
	hasMain := false
	for index := range r.Stock {
		item := &r.Stock[index]
		item.Name = canonical(item.Name)
		if !item.valid(true) {
			return fmt.Sprintf("stock[%d]", index)
		}
		hasMain = hasMain || item.main()
	}
	if !hasMain {
		return "stock"
	}
	return ""
}
