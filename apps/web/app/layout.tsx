import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata={title:'DocuLens — answers grounded in your documents',description:'Private document intelligence with traceable citations.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
