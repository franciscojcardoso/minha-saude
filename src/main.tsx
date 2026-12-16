import React from 'react';
import { createRoot } from 'react-dom/client';
import { SecureApp } from './SecureApp';
import { LegacyApp } from './LegacyApp';
import './style.css';

const App = import.meta.env.VITE_USE_SUPABASE === 'true' ? SecureApp : LegacyApp;
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
