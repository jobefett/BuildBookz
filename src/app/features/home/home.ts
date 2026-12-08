import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LucideBookMarked } from '@lucide/angular';

/** Placeholder home page for phase 2; the real pages come in later phases. */
@Component({
  selector: 'app-home',
  imports: [LucideBookMarked],
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {}
