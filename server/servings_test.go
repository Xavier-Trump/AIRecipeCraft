package main

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestForServings(t *testing.T) {
	dishes := lightRecipes(t)
	raw, err := os.ReadFile("../web/src/menus.json")
	if err != nil {
		t.Fatal(err)
	}
	var menus []struct {
		Recipes []recipe `json:"recipes"`
	}
	if err := json.Unmarshal(raw, &menus); err != nil {
		t.Fatal(err)
	}
	for _, menu := range menus {
		dishes = append(dishes, menu.Recipes...)
	}

	for _, dish := range dishes {
		before := jsonBytes(t, dish)
		scaled := forServings(dish, 3)
		if scaled.Servings != 3 {
			t.Fatalf("%s servings = %d, want 3", dish.ID, scaled.Servings)
		}
		if restored := forServings(scaled, dish.Servings); !reflect.DeepEqual(restored, dish) {
			t.Errorf("%s did not round-trip\n got: %#v\nwant: %#v", dish.ID, restored, dish)
		}
		if after := jsonBytes(t, dish); string(after) != string(before) {
			t.Errorf("%s was mutated during scaling", dish.ID)
		}
	}

	t.Run("inline quantities, alternative text, and nullable amounts", func(t *testing.T) {
		altFixture := alternative{
			To:     ingredient{Name: "嫩豆腐", Amount: testAmount(100), Unit: "g"},
			Reason: "原需 2 个，盐 2g，煮 3 分钟。",
			Adjust: "加 1 根和 1 瓣，切 0.5 厘米。",
			Steps:  []string{"加 10mL，等 15 秒。"},
		}
		dish := recipe{
			ID:       "inline",
			Servings: 2,
			Needs: []ingredient{
				{Name: "鸡蛋", Amount: testAmount(2), Unit: "个"},
				{Name: "盐", Unit: "g"},
			},
			Steps: []string{
				"鸡蛋 2 个、蒜 1 瓣、葱 1 根，油 10mL，盐 2g。切 0.5 厘米见方，静置 2 小时，煮 3～5 分钟，等 15 秒。",
			},
			Alternative: &altFixture,
		}

		got := forServings(dish, 3)
		wantSteps := []string{
			"鸡蛋 3 个、蒜 1.5 瓣、葱 1.5 根，油 15mL，盐 3g。切 0.5 厘米见方，静置 2 小时，煮 3～5 分钟，等 15 秒。",
		}
		if !reflect.DeepEqual(got.Steps, wantSteps) {
			t.Fatalf("steps = %#v, want %#v", got.Steps, wantSteps)
		}
		if *got.Needs[0].Amount != 3 || got.Needs[1].Amount != nil {
			t.Fatalf("needs = %#v", got.Needs)
		}
		if got.Alternative.Reason != "原需 3 个，盐 3g，煮 3 分钟。" ||
			got.Alternative.Adjust != "加 1.5 根和 1.5 瓣，切 0.5 厘米。" ||
			!reflect.DeepEqual(got.Alternative.Steps, []string{"加 15mL，等 15 秒。"}) ||
			*got.Alternative.To.Amount != 150 {
			t.Fatalf("alternative = %#v", got.Alternative)
		}
		if *dish.Needs[0].Amount != 2 || *dish.Alternative.To.Amount != 100 ||
			dish.Alternative.Reason != "原需 2 个，盐 2g，煮 3 分钟。" {
			t.Fatal("original recipe was mutated")
		}
		if got.Needs[0].Amount == dish.Needs[0].Amount || got.Alternative.To.Amount == dish.Alternative.To.Amount {
			t.Fatal("scaled recipe shares amount pointers with original")
		}

		unchanged := forServings(recipe{
			Servings: 2,
			Needs:    []ingredient{{Name: "盐", Unit: "g"}},
			Steps:    []string{"盐 2.0g。"},
			Alternative: &alternative{
				To: ingredient{Name: "油", Unit: "mL"},
			},
		}, 2)
		if unchanged.Steps[0] != "盐 2.0g。" || unchanged.Needs[0].Amount != nil ||
			unchanged.Alternative.To.Amount != nil {
			t.Fatalf("equal servings changed = %#v", unchanged)
		}
	})
}
