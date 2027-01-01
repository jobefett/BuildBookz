import { Injector, inject } from '@angular/core';
import {
  type CanActivateFn,
  type CanDeactivateFn,
  type ResolveFn,
  Router,
  type Routes,
} from '@angular/router';

import {
  redirectToOwnProfile,
  requireAuth,
  requireGuest,
  requireMissingUsername,
  requireUsername,
} from './core/auth/guards';
import { KeptPages } from './core/layout/kept-pages';
import { Shell } from './core/layout/shell';

const authPage = () => import('./features/auth/auth-page').then((m) => m.AuthPage);
const bookPage = () => import('./features/books/book-page').then((m) => m.BookPage);

/**
 * Lets the clicked cover fly to the book's page. The code comes with the first cover a page
 * shows, so it is not part of the first load.
 */
const bookFlight: ResolveFn<void> = async (route) => {
  const injector = inject(Injector);
  const { BookFlight } = await import('./shared/ui/book-flight');
  await injector.get(BookFlight).start(route.params['slug'], bookPage);
};

/** Back to a list or a book that was kept: the cover flies to its place there. */
const bookFlightBack: CanDeactivateFn<unknown> = async (_page, route, _state, next) => {
  const injector = inject(Injector);
  if (!injector.get(KeptPages).waits(next.url)) return true;
  const { BookFlight } = await import('./shared/ui/book-flight');
  await injector.get(BookFlight).back(route.params['slug']);
  return true;
};

/** The reader's own requests had tabs of "Razmene" (`?tab=received|sent`); they have a page now. */
const oldTradeTabs: CanActivateFn = (route) => {
  const tab = route.queryParamMap.get('tab');
  if (tab !== 'received' && tab !== 'sent') return true;
  return inject(Router).createUrlTree(['/trades/mine'], {
    queryParams: tab === 'sent' ? { tab } : {},
  });
};

// `keep`: Back shows the page as the reader left it (see KeptPages)
export const routes: Routes = [
  {
    path: 'login',
    canActivate: [requireGuest],
    loadComponent: authPage,
    data: { mode: 'login', noindex: true },
    title: $localize`:@@title.login:Prijava · BuildBookz`,
  },
  {
    path: 'register',
    canActivate: [requireGuest],
    loadComponent: authPage,
    data: { mode: 'register', noindex: true },
    title: $localize`:@@title.register:Registracija · BuildBookz`,
  },
  {
    path: 'confirm',
    loadComponent: () => import('./features/auth/confirm').then((m) => m.Confirm),
    data: { noindex: true },
    title: $localize`:@@title.confirm:Potvrda adrese · BuildBookz`,
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./features/auth/forgot-password').then((m) => m.ForgotPassword),
    data: { noindex: true },
    title: $localize`:@@title.forgot:Zaboravljena lozinka · BuildBookz`,
  },
  {
    path: 'new-password',
    loadComponent: () => import('./features/auth/new-password').then((m) => m.NewPassword),
    data: { noindex: true },
    title: $localize`:@@title.newPassword:Nova lozinka · BuildBookz`,
  },
  {
    path: 'confirm-email',
    loadComponent: () => import('./features/auth/confirm-email').then((m) => m.ConfirmEmail),
    data: { noindex: true },
    title: $localize`:@@title.confirmEmail:Promena adrese · BuildBookz`,
  },
  {
    path: 'goodbye',
    loadComponent: () => import('./features/auth/goodbye').then((m) => m.Goodbye),
    data: { noindex: true },
    title: 'BuildBookz',
  },
  {
    path: 'welcome',
    canActivate: [requireMissingUsername],
    data: { noindex: true },
    loadComponent: () => import('./features/auth/welcome').then((m) => m.Welcome),
    title: $localize`:@@title.welcome:Korisničko ime · BuildBookz`,
  },
  {
    path: '',
    component: Shell,
    canActivateChild: [requireUsername],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
        title: 'BuildBookz',
        data: { keep: true },
      },
      {
        path: 'u/:username',
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
        title: $localize`:@@title.profile:Profil · BuildBookz`,
        data: { keep: true },
      },
      {
        path: 'profile',
        canActivate: [redirectToOwnProfile],
        loadComponent: () => import('./features/profile/my-profile').then((m) => m.MyProfile),
        title: $localize`:@@title.myProfile:Moj profil · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'books',
        loadComponent: () => import('./features/books/catalogue').then((m) => m.Catalogue),
        title: $localize`:@@title.books:Knjige · BuildBookz`,
        data: {
          keep: true,
          description: $localize`:@@meta.books:Katalog knjiga koje čitaoci BuildBookz-a drže na policama, po žanrovima.`,
        },
      },
      {
        path: 'books/add',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/books/add-book').then((m) => m.AddBook),
        title: $localize`:@@title.addBook:Dodaj knjigu · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'books/:slug',
        loadComponent: bookPage,
        resolve: { flight: bookFlight },
        canDeactivate: [bookFlightBack],
        title: $localize`:@@title.book:Knjiga · BuildBookz`,
        data: { keep: true },
      },
      {
        path: 'people',
        loadComponent: () => import('./features/readers/people').then((m) => m.People),
        title: $localize`:@@title.people:Čitaoci · BuildBookz`,
        data: {
          keep: true,
          description: $localize`:@@meta.people:Čitaoci BuildBookz-a: ko još čita, odakle je i šta drži na polici.`,
        },
      },
      {
        path: 'similar',
        loadComponent: () => import('./features/readers/similar').then((m) => m.Similar),
        title: $localize`:@@title.similar:Sličan ukus · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'stats',
        loadComponent: () => import('./features/stats/stats-page').then((m) => m.StatsPage),
        title: $localize`:@@title.stats:Statistika · BuildBookz`,
        data: {
          keep: true,
          description: $localize`:@@meta.stats:Najposedovanije, najbolje ocenjene i najželjenije knjige na BuildBookz-u i najčitaniji žanrovi.`,
        },
      },
      {
        path: 'friends',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/friends/friends').then((m) => m.Friends),
        title: $localize`:@@title.friends:Prijatelji · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'trades/mine',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/trades/my-trades').then((m) => m.MyTrades),
        title: $localize`:@@title.myTrades:Moje razmene · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'trades',
        canActivate: [oldTradeTabs],
        // also when only `?tab=` changes, as from an old link inside the app
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        loadComponent: () => import('./features/trades/trades').then((m) => m.Trades),
        title: $localize`:@@title.trades:Sve razmene · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'messages',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/messages/messages').then((m) => m.Messages),
        title: $localize`:@@title.messages:Poruke · BuildBookz`,
        data: { noindex: true },
        // the list stays on the left while conversations open on the right
        children: [
          {
            path: ':username',
            loadComponent: () =>
              import('./features/messages/conversation').then((m) => m.Conversation),
          },
        ],
      },
      {
        path: 'privacy',
        loadComponent: () => import('./features/legal/privacy').then((m) => m.Privacy),
        title: $localize`:@@title.privacy:Privatnost · BuildBookz`,
        data: {
          description: $localize`:@@meta.privacy:Šta BuildBookz čuva o čitaocima, ko to vidi i kako se briše.`,
        },
      },
      {
        path: 'terms',
        loadComponent: () => import('./features/legal/terms').then((m) => m.Terms),
        title: $localize`:@@title.terms:Uslovi korišćenja · BuildBookz`,
        data: {
          description: $localize`:@@meta.terms:Pravila po kojima BuildBookz radi: nalog, šta se objavljuje, razmene i prijave.`,
        },
      },
      {
        path: 'account',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/account/account-page').then((m) => m.AccountPage),
        title: $localize`:@@title.account:Nalog · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'library',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/library/library').then((m) => m.Library),
        title: $localize`:@@title.library:Moja biblioteka · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: 'search',
        loadComponent: () => import('./features/search/search-page').then((m) => m.SearchPage),
        title: $localize`:@@title.search:Pretraga · BuildBookz`,
        data: { noindex: true, keep: true },
      },
      {
        path: '**',
        loadComponent: () => import('./shared/ui/not-found').then((m) => m.NotFound),
        title: $localize`:@@title.notFound:Stranica nije pronađena · BuildBookz`,
        data: { noindex: true },
      },
    ],
  },
];
