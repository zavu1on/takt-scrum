import { TaskItem, TaskList } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import { isAllowedHref } from './normalize-href';

/**
 * The Tiptap extensions of the editor and of the read-only view.
 * They produce only the nodes, marks and attributes that `richTextDocSchema` accepts.
 */
export const richTextExtensions = [
  // Tiptap 3 gives links a `title` attribute, which the contract does not allow, so the Link
  // extension inside StarterKit is replaced by a copy without it.
  StarterKit.extend({
    addExtensions() {
      return (this.parent?.() ?? []).map((extension) =>
        extension.name === 'link'
          ? extension.extend({
              addAttributes(this: { parent?: () => Record<string, unknown> }) {
                const { title: _title, ...attributes } = this.parent?.() ?? {};
                // A stored `target`, `rel` or `class` must never reach the DOM: the link always
                // gets them from `HTMLAttributes` below, even if old or hostile data says otherwise.
                return {
                  ...attributes,
                  target: { default: null, rendered: false },
                  rel: { default: null, rendered: false },
                  class: { default: null, rendered: false },
                };
              },
            })
          : extension,
      );
    },
  }).configure({
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      protocols: ['http', 'https', 'mailto'],
      isAllowedUri: (url) => isAllowedHref(url),
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
    },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
];
