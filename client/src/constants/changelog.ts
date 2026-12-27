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
        version: '2.10.0',
        highlights: [
            'New, off by default: delete a project 3 days after you export it (Settings → Export)',
            'Exporting with it on shows the deletion date, with Keep project and Delete now',
            'The project panel shows the time remaining. Editing a project cancels its timer until you export again',
            'You are now told when a page has to be left out of an exported PDF',
            'The project panel previews each first page, and page counts update at once',
        ],
    },
]
