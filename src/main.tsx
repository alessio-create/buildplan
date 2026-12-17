import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ProposalPage } from './Proposal.tsx';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {/* A proposal link (#proposal=...) opens the proposal alone: nothing of the boards on this computer is read. */}
    {location.hash.startsWith('#proposal=') ? <ProposalPage code={location.hash.slice('#proposal='.length)} /> : <App />}
  </StrictMode>,
);
