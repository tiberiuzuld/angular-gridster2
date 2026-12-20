import { Routes } from '@angular/router';

import { Workbench } from './sections/workbench/workbench';

export const appRoutes: Routes = [
  { path: '', component: Workbench },
  { path: '**', redirectTo: '' }
];
