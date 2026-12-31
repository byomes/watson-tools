import type { Metadata, Viewport } from 'next'
import WatsonBar from '../../cat/WatsonBar'
import { ProjectsScreen } from '../WatsonScreens'

export const metadata: Metadata = { title: 'Watson Projects', robots: { index: false, follow: false } }

// Static theme-color pair (Bill's dark-mode pattern): Watson blue in both schemes, matching WatsonBar.
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#064C7C' },
    { media: '(prefers-color-scheme: dark)', color: '#064C7C' },
  ],
}

export default function Page() {
  return <><WatsonBar /><ProjectsScreen /></>
}
