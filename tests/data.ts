import { readFileSync } from 'node:fs';
import type { Pool, Recipe } from '../src/core';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const pools: Pool[] = read('mods.json');
export const recipes: Recipe[] = read('recipes.json').recipes;
export const pool = (id: string) => pools.find(p => p.id === id)!;
