import type { Routes } from '@angular/router';

import {
  redirectToOwnProfile,
  requireAuth,
  requireGuest,
  requireMissingUsername,
  requireUsername,
} from './core/auth/guards';
import { Shell } from './core/layout/shell';

const comingSoon = (title: string) => ({
  loadComponent: () => import('./shared/ui/coming-soon').then((m) => m.ComingSoon),
  data: { title },
});

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [requireGuest],
    loadComponent: () => import('./features/auth/auth-page').then((m) => m.AuthPage),
    data: { mode: 'login' },
    title: $localize`:@@title.login:Prijava · BuildBookz`,
  },
  {
    path: 'register',
    canActivate: [requireGuest],
    loadComponent: () => import('./features/auth/auth-page').then((m) => m.AuthPage),
    data: { mode: 'register' },
    title: $localize`:@@title.register:Registracija · BuildBookz`,
  },
  {
    path: 'welcome',
    canActivate: [requireMissingUsername],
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
      },
      {
        path: 'books',
        loadComponent: () => import('./features/books/catalogue').then((m) => m.Catalogue),
        title: $localize`:@@title.books:Knjige · BuildBookz`,
      },
      {
        path: 'books/add',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/books/add-book').then((m) => m.AddBook),
        title: $localize`:@@title.addBook:Dodaj knjigu · BuildBookz`,
      },
      {
        path: 'books/:slug',
        loadComponent: () => import('./features/books/book-page').then((m) => m.BookPage),
        title: $localize`:@@title.book:Knjiga · BuildBookz`,
      },
      { path: 'people', ...comingSoon($localize`:@@nav.people:Čitaoci`) },
      { path: 'similar', ...comingSoon($localize`:@@nav.similar:Sličan ukus`) },
      {
        path: 'friends',
        canActivate: [requireAuth],
        ...comingSoon($localize`:@@nav.friends:Prijatelji`),
      },
      {
        path: 'library',
        canActivate: [requireAuth],
        loadComponent: () => import('./features/library/library').then((m) => m.Library),
        title: $localize`:@@title.library:Moja biblioteka · BuildBookz`,
      },
      { path: 'search', ...comingSoon($localize`:@@nav.search:Pretraga`) },
      {
        path: '**',
        loadComponent: () => import('./shared/ui/not-found').then((m) => m.NotFound),
        title: $localize`:@@title.notFound:Stranica nije pronađena · BuildBookz`,
      },
    ],
  },
];
