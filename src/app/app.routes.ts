import type { Routes } from '@angular/router';

import {
  redirectToOwnProfile,
  requireAuth,
  requireGuest,
  requireMissingUsername,
  requireUsername,
} from './core/auth/guards';
import { Shell } from './core/layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [requireGuest],
    loadComponent: () => import('./features/auth/auth-page').then((m) => m.AuthPage),
    data: { mode: 'login', noindex: true },
    title: $localize`:@@title.login:Prijava · BuildBookz`,
  },
  {
    path: 'register',
    canActivate: [requireGuest],
    loadComponent: () => import('./features/auth/auth-page').then((m) => m.AuthPage),
    data: { mode: 'register', noindex: true },
    title: $localize`:@@title.register:Registracija · BuildBookz`,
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
      },
      {
        path: 'u/:username',
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
        title: $localize`:@@title.profile:Profil · BuildBookz`,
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
          description: $localize`:@@meta.books:Katalog knjiga koje čitaoci BuildBookz-a drže na policama, po žanrovima.`,
        },
      },
      {
        path: 'books/add',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/books/add-book').then((m) => m.AddBook),
        title: $localize`:@@title.addBook:Dodaj knjigu · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'books/:slug',
        loadComponent: () => import('./features/books/book-page').then((m) => m.BookPage),
        title: $localize`:@@title.book:Knjiga · BuildBookz`,
      },
      {
        path: 'people',
        loadComponent: () => import('./features/readers/people').then((m) => m.People),
        title: $localize`:@@title.people:Čitaoci · BuildBookz`,
        data: {
          description: $localize`:@@meta.people:Čitaoci BuildBookz-a: ko još čita, odakle je i šta drži na polici.`,
        },
      },
      {
        path: 'similar',
        loadComponent: () => import('./features/readers/similar').then((m) => m.Similar),
        title: $localize`:@@title.similar:Sličan ukus · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'stats',
        loadComponent: () => import('./features/stats/stats-page').then((m) => m.StatsPage),
        title: $localize`:@@title.stats:Statistika · BuildBookz`,
        data: {
          description: $localize`:@@meta.stats:Najposedovanije, najbolje ocenjene i najželjenije knjige na BuildBookz-u i najčitaniji žanrovi.`,
        },
      },
      {
        path: 'friends',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/friends/friends').then((m) => m.Friends),
        title: $localize`:@@title.friends:Prijatelji · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'trades',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/trades/trades').then((m) => m.Trades),
        title: $localize`:@@title.trades:Razmene · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'messages',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/messages/messages').then((m) => m.Messages),
        title: $localize`:@@title.messages:Poruke · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'messages/:username',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/messages/conversation').then((m) => m.Conversation),
        title: $localize`:@@title.messages:Poruke · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'library',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/library/library').then((m) => m.Library),
        title: $localize`:@@title.library:Moja biblioteka · BuildBookz`,
        data: { noindex: true },
      },
      {
        path: 'search',
        loadComponent: () => import('./features/search/search-page').then((m) => m.SearchPage),
        title: $localize`:@@title.search:Pretraga · BuildBookz`,
        data: { noindex: true },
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
