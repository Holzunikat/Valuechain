import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { AppProvider } from './AppContext';
import { FeedbackProvider } from './components/feedback';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <FeedbackProvider>
        <AppProvider>
          <App />
        </AppProvider>
      </FeedbackProvider>
    </BrowserRouter>
  </StrictMode>,
);
