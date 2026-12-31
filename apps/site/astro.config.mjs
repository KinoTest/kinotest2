// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config

//busca variable entorno 

export default defineConfig({

     devToolbar: {
    enabled: false,
  },

    vite: {
  envDir: '../..',
},
});
