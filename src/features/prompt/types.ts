export type PromptResponse = Record<string, any> | undefined;

export enum PromptDialogType {
  GENERIC = 'generic',
  CONFIRMATION = 'confirmation',
}

/** One line of a message; the subject is set in bold in front of the text. */
export type PromptMessageLine = { subject: string; text: string };

export type PromptOptions = Partial<{
  cancelButtonLabel: string;
  initialValues: Record<string, any>;
  message: string | PromptMessageLine[];
  /**
   * Whether a confirmation advises against going on: its cancel button is the
   * prominent one and has the focus.
   */
  preferCancel: boolean;
  schema: Record<string, any>;
  submitButtonLabel: string;
  title: string;
}>;
