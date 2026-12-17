import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SharePage } from './Proposal.tsx';
import { isShareLink } from './share.ts';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {/* A share link (#share=..., and the older #proposal=... and #plan=...) opens it alone: nothing of the boards on this computer is read. */}
    {isShareLink(location.hash) ? <SharePage hash={location.hash} /> : <App />}
  </StrictMode>,
);
