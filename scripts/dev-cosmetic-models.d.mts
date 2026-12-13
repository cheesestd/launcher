import type { Plugin } from 'vite'

export const DEV_MODELS_PATH: string
export const COSMETICS_PATH: string
export function modelFiles(id: string): string[]
export function cosmeticsCatalog(dir?: string): unknown
export function devCosmeticModels(): Plugin
export function localCosmetics(): Plugin
