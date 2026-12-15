import type { Metadata } from 'next'
import WatsonBar from '../../cat/WatsonBar'
import ToolsPage from './ToolsPage'

export const metadata: Metadata = { title: 'Watson tools and skills', robots: { index: false, follow: false } }

export default function Page() {
  return <><WatsonBar /><ToolsPage /></>
}
