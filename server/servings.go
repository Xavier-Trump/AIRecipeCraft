package main

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Fixture instructions use these units for ingredients. Keep times and dimensions intact.
var inlineQuantities = regexp.MustCompile(`[0-9]+(?:[.][0-9]+)?[ \t]*(?:mL|g|个|根|瓣)`)

func forServings(dish recipe, servings int) recipe {
	if dish.Servings <= 0 || servings <= 0 || servings == dish.Servings {
		return dish
	}
	factor := float64(servings) / float64(dish.Servings)
	scale := func(item ingredient) ingredient {
		if item.Amount != nil {
			amount := *item.Amount * factor
			item.Amount = &amount
		}
		return item
	}
	scaleText := func(text string) string {
		return inlineQuantities.ReplaceAllStringFunc(text, func(quantity string) string {
			number := strings.TrimRight(quantity, " \tmLg个根瓣")
			value, err := strconv.ParseFloat(number, 64)
			if err != nil {
				return quantity
			}
			return strconv.FormatFloat(value*factor, 'f', -1, 64) + quantity[len(number):]
		})
	}
	scaleSteps := func(steps []string) []string {
		result := make([]string, len(steps))
		for i, step := range steps {
			result[i] = scaleText(step)
		}
		return result
	}

	dish.Servings = servings
	dish.Needs = slices.Clone(dish.Needs)
	for i, item := range dish.Needs {
		dish.Needs[i] = scale(item)
	}
	dish.Steps = scaleSteps(dish.Steps)
	if dish.Alternative != nil {
		alt := *dish.Alternative
		alt.To = scale(alt.To)
		alt.Reason = scaleText(alt.Reason)
		alt.Adjust = scaleText(alt.Adjust)
		alt.Steps = scaleSteps(alt.Steps)
		dish.Alternative = &alt
	}
	return dish
}
