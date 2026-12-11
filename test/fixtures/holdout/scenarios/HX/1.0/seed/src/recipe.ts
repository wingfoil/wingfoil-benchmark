export interface Ingredient {
  readonly name: string;
  readonly grams: number;
}

export interface Recipe {
  readonly title: string;
  readonly servings: number;
  readonly ingredients: readonly Ingredient[];
}

export function totalGrams(recipe: Recipe): number {
  return recipe.ingredients.reduce((sum, ingredient) => sum + ingredient.grams, 0);
}
