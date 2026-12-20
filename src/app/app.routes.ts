import { Routes } from '@angular/router';

import { DragOut } from './sections/dragOut/drag-out';
import { Home } from './sections/home/home';
import { Keyboard } from './sections/keyboard/keyboard';
import { Rtl } from './sections/rtl/rtl';
import { Selection } from './sections/selection/selection';
import { Workbench } from './sections/workbench/workbench';

export const appRoutes: Routes = [
  { path: '', component: Workbench },
  // pages with no link to them: the browser tests in e2e drive their grids
  { path: 'fixture', component: Home },
  { path: 'dragOut', component: DragOut },
  { path: 'rtl', component: Rtl },
  { path: 'selection', component: Selection },
  { path: 'keyboard', component: Keyboard },
  { path: '**', redirectTo: '' }
];
