// Only the entry matching the current package.json version is ever shown
// in the in-app "What's new" dialog (see useWhatsNew.ts) — keep this in
// sync with the top ("latest") entry in CHANGELOG.md. Highlights should be
// short, user-facing bullet points, not a full technical changelog.

export interface ChangelogEntry {
    version: string
    highlights: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
    {
        version: '2.8.0',
        highlights: [
            'Switching themes now animates, with the new theme spreading from where you click',
            'Hindi and Marathi OCR are removed for now',
            'Fixed: unusual characters no longer make a PDF export fail',
        ],
    },
]
