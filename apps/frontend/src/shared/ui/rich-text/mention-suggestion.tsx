import type { MentionNodeAttrs } from '@tiptap/extension-mention';
import { ReactRenderer, type Editor } from '@tiptap/react';
import { PluginKey } from '@tiptap/pm/state';
import { exitSuggestion, type SuggestionOptions } from '@tiptap/suggestion';
import { MentionList, type MentionCandidate, type MentionListHandle } from './mention-list';

const pluginKey = new PluginKey('takt-mention');

/** Prefix match is too strict for names: "ве" must find "Вера" and "Лев". */
function filterCandidates(candidates: MentionCandidate[], query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return candidates.filter((candidate) => candidate.label.toLocaleLowerCase().includes(needle));
}

/**
 * The suggestion settings of the mention node: `@` opens a list of the candidates under the caret.
 * `getCandidates` is read on every key, so a changed list of members needs no new editor.
 */
export function createMentionSuggestion(
  getCandidates: () => MentionCandidate[],
): Omit<SuggestionOptions<MentionCandidate, MentionNodeAttrs>, 'editor'> {
  return {
    char: '@',
    pluginKey,
    items: ({ query }) => filterCandidates(getCandidates(), query),
    render: () => {
      let renderer: ReactRenderer<MentionListHandle> | null = null;
      let stopListening: (() => void) | null = null;
      let unmount: (() => void) | null = null;

      /**
       * `Esc` closes only the list. The host (a panel with its own `Esc`) listens on the document in
       * the capture phase and prevents the key, and ProseMirror skips a prevented key. So the list
       * takes the key first, on the window, and nobody below sees it.
       */
      function closeOnEscape(editor: Editor) {
        const handle = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          event.preventDefault();
          exitSuggestion(editor.view, pluginKey);
        };
        window.addEventListener('keydown', handle, true);
        stopListening = () => window.removeEventListener('keydown', handle, true);
      }

      return {
        onStart: (props) => {
          renderer = new ReactRenderer(MentionList, { props, editor: props.editor });
          renderer.element.style.zIndex = '60';
          // `mount` positions the list with autoUpdate and closes it on a click outside.
          unmount = props.mount(renderer.element);
          closeOnEscape(props.editor);
        },
        onUpdate: (props) => {
          renderer?.updateProps(props);
        },
        onKeyDown: (props) => renderer?.ref?.onKeyDown(props) ?? false,
        onExit: () => {
          stopListening?.();
          stopListening = null;
          unmount?.();
          unmount = null;
          renderer?.destroy();
          renderer = null;
        },
      };
    },
  };
}
