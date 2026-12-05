import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const [owner = '', repository = ''] = (process.env.GITHUB_REPOSITORY || '').split('/');
const userSite = repository.toLowerCase() === owner.toLowerCase() + '.github.io';
const base = process.env.GITHUB_ACTIONS && repository && !userSite ? '/' + repository + '/' : '/';

export default defineConfig({ plugins: [react()], base });
