import Mention from '@tiptap/extension-mention';

/** The chip style of a mention in the view and in the editor. */
const MENTION_CHIP_CLASS = 'rounded bg-primary/10 px-1 font-medium text-primary';

/**
 * The mention node. The view always has it, so a stored comment shows its chips. The editor adds
 * it only when it gets the `mentions` prop, so the description never gets a mention.
 */
export const mentionExtension = Mention.configure({
  HTMLAttributes: { class: MENTION_CHIP_CLASS },
  deleteTriggerWithBackspace: true,
});
