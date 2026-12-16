import React from 'react';
import { createRoot } from 'react-dom/client';
import { SecureApp } from './SecureApp';
import './style.css';

createRoot(document.getElementById('root')!).render(<React.StrictMode><SecureApp /></React.StrictMode>);
