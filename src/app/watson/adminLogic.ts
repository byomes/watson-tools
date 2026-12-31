// Pure helpers for the Watson projects, memory, usage, and settings screens. No React, no network.

export type ThemeChoice = 'system' | 'light' | 'dark'
export type FontSize = 'small' | 'medium' | 'large'
export type Note = { id?: string; text: string; created_at?: string }
export type ProjectFile = { id: string; name: string; kind: string }
export type Project = { id: string; name: string; instructions: string; notes: Note[]; file_ids: string[]; files: ProjectFile[]; created_at: string; updated_at: string }

export const THEME_KEY = 'watson-theme'
export const FONT_KEY = 'watson-font'

export function parseTheme(value: string | null | undefined): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system'
}

// Explicit light or dark wins; "system" follows the device setting.
export function themeIsDark(choice: ThemeChoice, systemDark: boolean): boolean {
  if (choice === 'dark') return true
  if (choice === 'light') return false
  return systemDark
}

export function parseFont(value: string | null | undefined): FontSize {
  return value === 'small' || value === 'large' ? value : 'medium'
}

export function fontClass(size: FontSize): string {
  return size === 'small' ? 'text-sm' : size === 'large' ? 'text-lg' : 'text-base'
}

// One note per line in a textarea. Blank lines are dropped; long lines are cut to the server's limit.
export function notesFromText(text: string, limit = 200, maxChars = 2000): { text: string }[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, limit).map(line => ({ text: line.slice(0, maxChars) }))
}

export function textFromNotes(notes: Note[]): string {
  return notes.map(note => note.text).join('\n')
}

export function validProjectName(name: string): boolean {
  return name.trim().length >= 1 && name.trim().length <= 120
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0.00'
  return value >= 0.01 || value === 0 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`
}

export function formatTokens(value: number): string {
  return Math.round(Number.isFinite(value) ? value : 0).toLocaleString('en-US')
}

export function errorText(status: number): string {
  if (status === 404) return 'That item is gone. Refresh the list.'
  if (status === 400) return 'Watson did not accept that. Check the text and try again.'
  return `Watson returned ${status}.`
}
