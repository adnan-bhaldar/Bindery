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
            'The animation is skipped when Reduce motion is on',
            'Fixed: exporting a PDF with Hindi or Marathi OCR text or watermarks no longer fails',
        ],
    },
]
