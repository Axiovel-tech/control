export type PromptResponse = Record<string, any> | undefined;

export enum PromptDialogType {
  GENERIC = 'generic',
  CONFIRMATION = 'confirmation',
}

export type PromptOptions = Partial<{
  cancelButtonLabel: string;
  /** A confirmation opens with the focus on its cancel button. */
  focusCancel: boolean;
  initialValues: Record<string, any>;
  message: string;
  schema: Record<string, any>;
  submitButtonLabel: string;
  title: string;
}>;
