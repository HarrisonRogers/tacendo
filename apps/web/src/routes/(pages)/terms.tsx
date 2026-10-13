import { createFileRoute } from '@tanstack/react-router'
import LegalPage from '../../components/legal/legalPage'
import { termsDocument } from '../../components/legal/legalDocuments'
import { legalHead } from '../../lib/legal'

export const Route = createFileRoute('/(pages)/terms')({
  ssr: true,
  head: () => legalHead(termsDocument.title, termsDocument.description, '/terms'),
  component: () => <LegalPage document={termsDocument} />,
})
