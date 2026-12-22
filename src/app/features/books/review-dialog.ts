import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';

import { type MyReview, type ReviewedBook, Reviews } from '../../core/reviews/reviews';
import { REVIEW_MAX, reviewSchema } from '../../core/validation/schemas';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { RatingInput } from '../../shared/ui/rating-input';
import { Toasts } from '../../shared/ui/toast';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

export interface ReviewDialogData {
  book: ReviewedBook & { title: string };
  review: MyReview | null;
}

/** Closes with the saved review, or with null after the review was deleted. */
export type ReviewDialogResult = MyReview | null;

/** Write, change or delete the signed-in reader's review of one book. */
@Component({
  selector: 'app-review-dialog',
  imports: [ReactiveFormsModule, RatingInput, LucideX],
  templateUrl: './review-dialog.html',
  host: { class: 'bb-dialog block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewDialog {
  private readonly ref = inject<DialogRef<ReviewDialogResult>>(DialogRef);
  private readonly dialog = inject(Dialog);
  private readonly reviews = inject(Reviews);
  private readonly toasts = inject(Toasts);
  protected readonly data = inject<ReviewDialogData>(DIALOG_DATA);

  protected readonly errorOf = errorOf;
  protected readonly max = REVIEW_MAX;
  protected readonly ratingLabel = $localize`:@@review.field.rating:Ocena`;
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    rating: [this.data.review?.rating as number | null, zodValidator(reviewSchema.shape.rating)],
    body: [this.data.review?.body ?? '', zodValidator(reviewSchema.shape.body)],
  });

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    const parsed = reviewSchema.safeParse(this.form.getRawValue());
    if (!parsed.success || this.busy()) return;

    await this.run(async () => {
      const saved = await this.reviews.save(this.data.book, parsed.data);
      if (!saved) return false;
      this.toasts.show(
        saved.body
          ? $localize`:@@review.saved:Recenzija je sačuvana.`
          : $localize`:@@review.ratingSaved:Ocena je sačuvana.`,
      );
      this.ref.close(saved);
      return true;
    });
  }

  protected remove(): void {
    const data: ConfirmData = {
      title: $localize`:@@review.remove.title:Obrisati ocenu i recenziju?`,
      message: $localize`:@@review.remove.message:Tvoja ocena i tekst za „${this.data.book.title}:title:“ biće obrisani.`,
      confirm: $localize`:@@review.remove.confirm:Obriši`,
    };
    const confirm = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    confirm.closed.subscribe((yes) => {
      if (!yes) return;
      void this.run(async () => {
        if (!(await this.reviews.remove(this.data.book.story_id))) return false;
        this.toasts.show($localize`:@@review.removed:Ocena i recenzija su obrisane.`);
        this.ref.close(null);
        return true;
      });
    });
  }

  protected close(): void {
    this.ref.close(undefined);
  }

  private async run(action: () => Promise<boolean>): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    const ok = await action().catch(() => false);
    this.busy.set(false);
    this.failed.set(!ok);
  }
}
