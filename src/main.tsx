import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ProposalPage } from './Proposal.tsx';
import { PlanPage } from './Plan.tsx';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {/* A proposal or plan link (#proposal=..., #plan=...) opens it alone: nothing of the boards on this computer is read. */}
    {location.hash.startsWith('#proposal=') ? <ProposalPage code={location.hash.slice('#proposal='.length)} />
      : location.hash.startsWith('#plan=') ? <PlanPage code={location.hash.slice('#plan='.length)} /> : <App />}
  </StrictMode>,
);
