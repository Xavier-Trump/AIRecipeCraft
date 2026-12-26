package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

const fakeDeepSeekKey = "unit-test-key"

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func fakeDeepSeek(status int, reply []byte, observe func(*http.Request, []byte)) *http.Client {
	return &http.Client{Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
		body, err := io.ReadAll(req.Body)
		if err != nil {
			return nil, err
		}
		if observe != nil {
			observe(req, body)
		}
		return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(reply)), Request: req}, nil
	})}
}

func modelReply(t *testing.T, content any, usage modelUsage) []byte {
	t.Helper()
	message := map[string]string{"content": string(jsonBytes(t, content))}
	return jsonBytes(t, map[string]any{
		"choices": []any{map[string]any{"finish_reason": "stop", "message": message}}, "usage": usage,
	})
}

func want(t *testing.T, ok bool, format string, args ...any) {
	t.Helper()
	if !ok {
		t.Fatalf(format, args...)
	}
}

func modelService(client *http.Client) *service {
	config := limits{10, 10, time.Second}
	api := newService(nil, config)
	api.model = newService(deepSeek(fakeDeepSeekKey, client), config)
	return api
}

func alternativeContent(from, to string) map[string]any {
	return map[string]any{"alternative": map[string]any{
		"from": from, "to": map[string]any{"name": to, "amount": 1, "unit": "个"},
		"name": "青椒鸡蛋汤", "alias": "翠影金花", "time": 12, "reason": "青椒清爽", "adjust": "改为煮制",
		"flavor": "更清香", "steps": []string{"青椒切丁，鸡蛋打散", "中火煮青椒3分钟", "淋入蛋液煮熟"}}}
}

func TestDeepSeekRequests(t *testing.T) {
	base := lightRecipes(t)[0]
	base.Alternative = nil
	regular := a04Request()
	regular.Source, regular.RequestID = "deepseek", "regular"
	swap := a04Request()
	swap.Source, swap.RequestID, swap.Recipe, swap.From = "deepseek", "swap", &base, "番茄"
	type check func(*testing.T, response)
	cases := []struct {
		name, prefix string
		input        request
		content      any
		tokens       int
		check        check
	}{
		{"recipes", recipePrompt, regular, map[string]any{"recipes": lightRecipes(t)}, 3200,
			func(t *testing.T, out response) { want(t, len(out.Recipes) == 3, "recipes = %#v", out) }},
		{"alternative", alternativePrompt, swap, alternativeContent("番茄", "青椒"), 950, func(t *testing.T, out response) {
			alt := out.Recipes[0].Alternative
			want(t, len(out.Recipes) == 1 && alt != nil && alt.ID == base.ID+"-alt" && alt.From == "番茄" && alt.To.Name == "青椒", "alternative = %#v", out)
		}},
	}
	for _, test := range cases {
		usage := modelUsage{321, 123, 45}
		var sent *http.Request
		var body []byte
		client := fakeDeepSeek(200, modelReply(t, test.content, usage), func(req *http.Request, raw []byte) { sent, body = req, raw })
		raw, err := deepSeek(fakeDeepSeekKey, client)(t.Context(), test.input)
		want(t, err == nil, "%s: %v", test.name, err)
		want(t, sent.Method == http.MethodPost && sent.URL.String() == deepSeekURL &&
			sent.Header.Get("Content-Type") == "application/json" && sent.Header.Get("Authorization") == "Bearer "+fakeDeepSeekKey, "%s", test.name)
		var envelope struct {
			Model          string
			MaxTokens      int               `json:"max_tokens"`
			ResponseFormat map[string]string `json:"response_format"`
			Thinking       map[string]string
			Messages       []struct{ Role, Content string }
		}
		err = json.Unmarshal(body, &envelope)
		want(t, err == nil && envelope.Model == modelName && envelope.MaxTokens == test.tokens &&
			envelope.ResponseFormat["type"] == "json_object" && envelope.Thinking["type"] == "disabled" &&
			len(envelope.Messages) == 2 && envelope.Messages[0].Role == "system" && envelope.Messages[1].Role == "user" &&
			strings.HasPrefix(envelope.Messages[0].Content, test.prefix), "%s: invalid request envelope (%v)", test.name, err)
		out := modelResult(test.input, raw)
		want(t, out.Status == 200 && out.Source == "deepseek" && out.Usage != nil && *out.Usage == usage, "%s: %#v", test.name, out)
		test.check(t, out)
	}
}

func TestDeepSeekAlternativeFailures(t *testing.T) {
	base := lightRecipes(t)[0]
	base.Alternative = nil
	frozen := alternativeContent("番茄", "青椒")
	frozen["alternative"].(map[string]any)["to"].(map[string]any)["state"] = "新鲜"
	for _, test := range []struct {
		name, from, state, wantCode string
		content                     any
	}{
		{"missing", "鸡蛋", "", "no_alternative", map[string]any{}},
		{"existing ingredient", "鸡蛋", "", "no_alternative", alternativeContent("鸡蛋", "番茄")},
		{"frozen replacement", "番茄", "冷冻", "no_alternative", frozen},
		{"malformed content", "鸡蛋", "", "invalid_response", "not-json"},
	} {
		input := a04Request()
		input.Source, input.Recipe, input.From, input.Stock[2].State = "deepseek", &base, test.from, test.state
		out := modelResult(input, modelReply(t, test.content, modelUsage{}))
		want(t, out.Status == 502 && out.Code == test.wantCode, "%s: %#v", test.name, out)
	}
}

func TestDeepSeekProviderErrorsAreRedacted(t *testing.T) {
	for _, test := range []struct {
		name, code string
		status     int
	}{
		{"unauthorized", "provider_auth", http.StatusUnauthorized},
		{"balance", "provider_balance", http.StatusPaymentRequired},
	} {
		input := a04Request()
		input.Source = "deepseek"
		client := fakeDeepSeek(test.status, []byte("sensitive "+fakeDeepSeekKey), nil)
		rec := post(t.Context(), modelService(client).handler(), jsonBytes(t, input))
		body := rec.Body.String()
		want(t, rec.Code == 502 && strings.Contains(body, `"code":"`+test.code+`"`) &&
			!strings.Contains(body, "sensitive") && !strings.Contains(body, fakeDeepSeekKey), "%s: %d %s", test.name, rec.Code, body)
	}
}

func TestDeepSeekConfigurationAndQuotas(t *testing.T) {
	missing := a04Request()
	missing.Source = "deepseek"
	calls := 0
	client := fakeDeepSeek(200, []byte("{}"), func(*http.Request, []byte) { calls++ })
	api := modelService(client)
	api.model = newService(deepSeek("", client), limits{1, 1, time.Second})
	rec := post(t.Context(), api.handler(), jsonBytes(t, missing))
	want(t, rec.Code == 503 && strings.Contains(rec.Body.String(), `"code":"not_configured"`) && calls == 0, "missing: %d %s", rec.Code, rec.Body)
	fixtureCalls, modelCalls := 0, 0
	client = fakeDeepSeek(200, modelReply(t, map[string]any{"recipes": lightRecipes(t)}, modelUsage{}), func(*http.Request, []byte) { modelCalls++ })
	api = newService(func(context.Context, request) ([]byte, error) { fixtureCalls++; return light, nil }, limits{1, 2, time.Second})
	api.model = newService(deepSeek(fakeDeepSeekKey, client), limits{1, 2, time.Second})
	for _, step := range []struct {
		source, id, code string
		status           int
	}{
		{"fixture", "f1", "", 200}, {"deepseek", "m1", "", 200},
		{"deepseek", "m2", "rate_limited", 429}, {"fixture", "f2", "rate_limited", 429},
	} {
		input := a04Request()
		input.Source, input.RequestID = step.source, step.id
		rec := post(t.Context(), api.handler(), jsonBytes(t, input))
		body := rec.Body.String()
		want(t, rec.Code == step.status && (step.code == "" || strings.Contains(body, `"code":"`+step.code+`"`)), "%s: %d %s", step.id, rec.Code, body)
	}
	want(t, fixtureCalls == 1 && modelCalls == 1, "calls: fixture=%d model=%d", fixtureCalls, modelCalls)
}

func TestDeepSeekStockStates(t *testing.T) {
	markFresh := func(dish *recipe, names map[string]bool) {
		for index := range dish.Needs {
			if names[dish.Needs[index].Name] {
				dish.Needs[index].State = "新鲜"
			}
		}
		if dish.Alternative != nil && names[dish.Alternative.To.Name] {
			dish.Alternative.To.State = "新鲜"
		}
	}
	frozen := a04Request()
	frozen.Source, frozen.Stock[0].State = "deepseek", "冷冻"
	dishes := lightRecipes(t)
	for index := range dishes {
		markFresh(&dishes[index], map[string]bool{"鸡蛋": true})
	}
	out := modelResult(frozen, modelReply(t, map[string]any{"recipes": dishes}, modelUsage{}))
	want(t, out.Status == 502 && out.Code == "no_valid_recipes" && len(out.Issues) > 0 &&
		out.Issues[0] == "recipes[0].inconsistent_ingredients", "frozen: %#v", out)
	unmarked := a04Request()
	unmarked.Source = "deepseek"
	stocked := map[string]bool{"鸡蛋": true, "番茄": true, "青椒": true}
	dishes = lightRecipes(t)
	for index := range dishes {
		markFresh(&dishes[index], stocked)
	}
	out = modelResult(unmarked, modelReply(t, map[string]any{"recipes": dishes}, modelUsage{}))
	want(t, out.Status == 200 && len(out.Recipes) == 3, "unmarked: %#v", out)
	for _, dish := range out.Recipes {
		for _, need := range dish.Needs {
			want(t, !stocked[need.Name] || need.State == "", "%s kept %q", need.Name, need.State)
		}
		if dish.Alternative != nil {
			want(t, dish.Alternative.To.State == "", "alternative kept %q", dish.Alternative.To.State)
		}
	}
}

func TestDeepSeekRejectsContradictoryRecipes(t *testing.T) {
	input := a04Request()
	input.Source = "deepseek"
	dishes := lightRecipes(t)
	dishes[0].Steps = []string{"微波解冻鸡蛋3分钟"}
	dishes[1].Steps = []string{"冷藏4小时"}
	dishes[2].Steps = []string{"加入熟米饭翻炒"}
	result, issues := candidates(input, jsonBytes(t, dishes))
	if len(result) != 0 || len(issues) != 4 {
		t.Fatal(issues)
	}

	base := lightRecipes(t)[0]
	alt := base.Alternative
	alt.Name = "青椒蛋炒饭"
	if validReplacement(alt, base, input.Stock) {
		t.Fatal("accepted fried rice with no rice")
	}
}

func TestMealChangesAreAtomic(t *testing.T) {
	input := a04Request()
	input.Source, input.Restrictions = "deepseek", "少盐"
	dishes := lightRecipes(t)
	dishes[1].Alternative = &alternative{
		Name: "蒸豆腐", Alias: "白玉", Time: 15, From: "鸡蛋", To: ingredient{Name: "嫩豆腐", Amount: testAmount(200), Unit: "g"},
		Reason: "留出鸡蛋", Adjust: "改蒸豆腐", Flavor: "清淡", Steps: []string{"嫩豆腐加盐蒸10分钟"},
	}
	changes := []mealChange{}
	for i, dish := range dishes[:2] {
		changes = append(changes, mealChange{Index: i + 1, Alternative: *dish.Alternative})
		dish.Alternative = nil
		input.Meal = append(input.Meal, mealDish{Recipe: dish, Swapped: i == 1})
	}
	input.Meal[1].Recipe.Servings = 4
	if err := input.validate(); err != "" {
		t.Fatal(err)
	}
	call := func(rows []mealChange) response {
		return modelResult(input, modelReply(t, map[string]any{"changes": rows}, modelUsage{}))
	}
	out := call(changes)
	if out.Status != 200 || len(out.Recipes) != 2 || out.Recipes[1].Servings != 4 || out.Recipes[0].ID != input.Meal[0].Recipe.ID {
		t.Fatal(out.Issues, out.Code)
	}
	for _, rows := range [][]mealChange{{}, {changes[0], changes[0]}, {changes[0], {Index: 3}}, {changes[0], {Index: 2}}} {
		if out := call(rows); out.Code != "no_meal_changes" || len(out.Recipes) > 0 {
			t.Fatal(out.Code)
		}
	}
	input.Meal[1].Recipe.ID = input.Meal[0].Recipe.ID
	if input.validate() == "" {
		t.Fatal("accepted duplicate dish")
	}
	input.Meal = input.Meal[:1]
	if input.validate() == "" {
		t.Fatal("accepted single dish")
	}
}
