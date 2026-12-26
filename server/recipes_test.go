package main

import (
	"encoding/json"
	"slices"
	"testing"
)

func testAmount(value float64) *float64 {
	return &value
}

func a04Request() request {
	return request{
		RequestID: "a04-fixture",
		Servings:  2,
		Stock: []ingredient{
			{Name: "鸡蛋", Amount: testAmount(3), Unit: "个"},
			{Name: "番茄", Amount: testAmount(2), Unit: "个"},
			{Name: "青椒", Amount: testAmount(1), Unit: "个"},
		},
		Filters: &filters{Cuisine: "中餐", Flavor: "清淡", Level: "新手友好", Limit: 20},
	}
}

func lightRecipes(t *testing.T) []recipe {
	t.Helper()
	var dishes []recipe
	if err := json.Unmarshal(light, &dishes); err != nil {
		t.Fatal(err)
	}
	if len(dishes) != 3 {
		t.Fatalf("light.json contains %d recipes, want 3", len(dishes))
	}
	return dishes
}

func jsonBytes(t *testing.T, value any) []byte {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func recipeIDs(dishes []recipe) []string {
	ids := make([]string, len(dishes))
	for index, dish := range dishes {
		ids[index] = dish.ID
	}
	return ids
}

func TestRequestValidate(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*request)
		want   string
	}{
		{"no main ingredient", func(r *request) { r.Stock = nil }, "stock"},
		{"only seasonings", func(r *request) {
			r.Stock = []ingredient{{Name: "盐", Unit: "g"}}
		}, "stock"},
		{"negative amount", func(r *request) {
			r.Stock[0].Amount = testAmount(-1)
		}, "stock[0]"},
		{"unknown amount", func(r *request) {
			r.Stock[0].Amount = nil
		}, ""},
		{"normal A04 fixture", func(*request) {}, ""},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			r := a04Request()
			test.mutate(&r)
			if got := r.validate(); got != test.want {
				t.Fatalf("validate() = %q, want %q", got, test.want)
			}
		})
	}
}

func TestCandidatesRejectInvalidDishesIndependently(t *testing.T) {
	tests := []struct {
		issue  string
		mutate func(*recipe)
	}{
		{"invalid_steps", func(d *recipe) { d.Steps = nil }},
		{"invalid_ingredient", func(d *recipe) { d.Needs[0].Unit = "杯" }},
		{"invalid_ingredient", func(d *recipe) { d.Needs[0].Amount = nil }},
		{"unmatched_recipe", func(d *recipe) { d.Needs = []ingredient{{Name: "食用油", Amount: testAmount(5), Unit: "mL"}} }},
		{"unmatched_recipe", func(d *recipe) { d.Cuisine = "西餐" }},
		{"unmatched_recipe", func(d *recipe) { d.Servings = 3 }},
		{"invalid_alternative", func(d *recipe) { d.Alternative.From = "未在菜谱中的食材" }},
		{"missing_thaw_step", func(d *recipe) { d.Needs[0].State = "冷冻" }},
	}
	for _, tc := range tests {
		dishes := lightRecipes(t)
		tc.mutate(&dishes[0])
		got, issues := candidates(a04Request(), jsonBytes(t, dishes))
		if !slices.Equal(recipeIDs(got), []string{"light-steam", "light-pepper"}) || !slices.Equal(issues, []string{"recipes[0]." + tc.issue, "insufficient_recipes"}) {
			t.Fatalf("expected %s, got %v %v", tc.issue, recipeIDs(got), issues)
		}
	}
}

func TestCandidatesDeduplicatesByMainsAndMethod(t *testing.T) {
	dishes := lightRecipes(t)
	renamed := lightRecipes(t)[0]
	renamed.ID, renamed.Name, renamed.Alternative.ID = "different-id", "换名番茄汤", "different-alt"
	slices.Reverse(renamed.Needs)
	raw := jsonBytes(t, []any{dishes[0], renamed, map[string]string{"steps": "不能是字符串"}, dishes[1], dishes[2]})
	got, issues := candidates(a04Request(), raw)
	if !slices.Equal(recipeIDs(got), recipeIDs(dishes)) || !slices.Equal(issues, []string{"recipes[1].duplicate", "recipes[2].invalid_format"}) {
		t.Fatal(recipeIDs(got), issues)
	}
}

func TestCandidatesPreservesSixDistinctRecipes(t *testing.T) {
	generate, err := fixtures("../web/src/menus.json")
	if err != nil {
		t.Fatal(err)
	}
	r := a04Request()
	r.Filters = &filters{}
	raw, err := generate(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	got, issues := candidates(r, raw)
	want := []string{"tomato", "pepper", "rice", "light-soup", "light-steam", "light-pepper"}
	if !slices.Equal(recipeIDs(got), want) || len(issues) > 0 {
		t.Fatal(recipeIDs(got), issues)
	}
}

func TestCandidatesFrozenInventory(t *testing.T) {
	r := a04Request()
	r.Stock[0].State = "冷冻"
	got, issues := candidates(r, light)
	if len(got) != 0 || !slices.Contains(issues, "recipes[0].missing_thaw_step") {
		t.Fatal(issues)
	}
}
