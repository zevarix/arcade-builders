import {defineConfig} from 'astro/config';
import starlight from '@astrojs/starlight';

const site = process.env.HANDBOOK_SITE || 'https://zevarix.github.io';
const base = process.env.HANDBOOK_BASE || '/arcade-builders/docs';
const editor = new URL(base.replace(/\/docs\/?$/, '/') , site).href;
export default defineConfig({
  site, base, trailingSlash:'always',
  integrations:[starlight({
    title:'Arcade Builders Handbook',
    description:'Design, build, wire and test your own arcade controllers and cabinets.',
    logo:{src:'./src/assets/logo.webp',replacesTitle:false},
    editLink:{baseUrl:'https://github.com/zevarix/arcade-builders/edit/main/handbook/'},
    social:[{icon:'github',label:'GitHub',href:'https://github.com/zevarix/arcade-builders'}],
    customCss:['./src/styles/theme.css'],
    sidebar:[
      {label:'Open controller studio',link:editor},
      {label:'Start here',items:[{label:'Handbook home',slug:'index'},{label:'Your first project',slug:'start/first-project'}]},
      {label:'Using the studio',items:[{autogenerate:{directory:'studio'}}]},
      {label:'Build a controller',items:[{autogenerate:{directory:'build'}}]},
      {label:'Build a cabinet',items:[{autogenerate:{directory:'cabinet'}}]},
      {label:'Reference library',items:[{autogenerate:{directory:'reference'}}]}
    ]
  })]
});
