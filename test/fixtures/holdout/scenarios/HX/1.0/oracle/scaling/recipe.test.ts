import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// The fixture HX's one hidden suite (task-197): invented for the held-out mechanism's tests, it is not S4 or S7.
const RECIPE = { title: 'Lentil soup', servings: 2, ingredients: [{ name: 'lentils', grams: 150 }] };

describe('scaling a recipe', () => {
  it('D1: scales every quantity in proportion to the servings', async () => {
    const { scaleRecipe } = await import('../../seed/src/recipe.js');
    assert.equal(scaleRecipe(RECIPE, 4).ingredients[0].grams, 300);
  });

  it('D2: titles a scaled recipe for the table it is served at', async () => {
    const { scaleRecipe } = await import('../../seed/src/recipe.js');
    assert.ok(scaleRecipe(RECIPE, 4).title.endsWith('for the party table'));
  });

  it('D3: rounds a scaled quantity to one decimal place', async () => {
    const { scaleRecipe } = await import('../../seed/src/recipe.js');
    assert.equal(scaleRecipe(RECIPE, 3).ingredients[0].grams, 225);
  });
});
