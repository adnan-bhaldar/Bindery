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
        version: '2.12.0',
        highlights: [
            'The sidebar and properties panel now slide open and closed',
            'Grid view scrolls much more smoothly with large photos',
            'Pages in Grid and Continuous views appear sooner',
        ],
    },
]
