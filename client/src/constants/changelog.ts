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
        version: '2.9.0',
        highlights: [
            'Newly imported PDF pages usually export sharp with their original text. Cropped, annotated or protected pages still export as images',
            'PDFs imported earlier need importing again, into a new project, to get this',
            'PDF pages look clearer in the preview',
            'Fixed: Auto page size now keeps the original size of PDF pages',
        ],
    },
]
