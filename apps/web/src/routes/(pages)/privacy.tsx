import { createFileRoute } from '@tanstack/react-router'
import LegalPage from '../../components/legal/legalPage'
import { privacyDocument } from '../../components/legal/legalDocuments'
import { legalHead } from '../../lib/legal'

export const Route = createFileRoute('/(pages)/privacy')({
  ssr: true,
  head: () => legalHead(privacyDocument.title, privacyDocument.description, '/privacy'),
  component: () => <LegalPage document={privacyDocument} />,
})
