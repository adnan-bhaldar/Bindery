import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

// ─── Tailwind class merger ────────────────────────────────────────────────────

export function cn(...inputs: ClassValue[]): string {
    return twMerge(clsx(inputs))
}

// ─── Format file size ─────────────────────────────────────────────────────────

export function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

// ─── Generate unique ID ───────────────────────────────────────────────────────

export function generateId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

// ─── Clamp number ─────────────────────────────────────────────────────────────

export function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max)
}

// ─── Check if image is landscape ─────────────────────────────────────────────

export function isLandscape(width: number, height: number): boolean {
    return width > height
}

// ─── Create object URL and track for cleanup ─────────────────────────────────

const trackedUrls = new Set<string>()

export function createTrackedObjectUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob)
    trackedUrls.add(url)
    return url
}

// ─── Sanitize filename ────────────────────────────────────────────────────────

export function sanitizeFilename(name: string): string {
    return name
        .replace(/[/\\?%*:|"<>]/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim()
}

// ─── Format date ──────────────────────────────────────────────────────────────

export function formatDate(timestamp: number): string {
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(timestamp))
}

// ─── Format relative time ─────────────────────────────────────────────────────

export function formatRelativeTime(timestamp: number): string {
    const diff = Date.now() - timestamp
    const seconds = Math.floor(diff / 1000)
    if (seconds < 60) return 'just now'
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days}d ago`
    return formatDate(timestamp)
}

// ─── Reorder array (for dnd-kit) ─────────────────────────────────────────────

export function reorderArray<T>(
    array: T[],
    fromIndex: number,
    toIndex: number
): T[] {
    const result = [...array]
    const [removed] = result.splice(fromIndex, 1)
    result.splice(toIndex, 0, removed)
    return result
}

// ─── Diff keys between two objects ────────────────────────────────────────────
// Used by the account settings save/load buttons — only fields that actually
// differ from current state get applied, so loading identical remote data is
// a genuine no-op rather than a same-value write that still triggers a re-render.

export function diffKeys<T extends object>(current: T, incoming: Partial<T>): Partial<T> {
    const diff: Partial<T> = {}
    for (const key of Object.keys(incoming) as (keyof T)[]) {
        if (incoming[key] !== current[key]) {
            diff[key] = incoming[key]
        }
    }
    return diff
}