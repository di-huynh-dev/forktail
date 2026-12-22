import { parseInline, type MarkdownBlock } from "@/core/utils/markdown";

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((token, index) =>
        token.code ? (
          <code key={index}>{token.text}</code>
        ) : token.bold ? (
          <strong key={index}>{token.text}</strong>
        ) : token.italic ? (
          <em key={index}>{token.text}</em>
        ) : (
          <span key={index}>{token.text}</span>
        ),
      )}
    </>
  );
}

export default function Markdown({ blocks }: { blocks: MarkdownBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "heading":
            return block.level <= 2 ? (
              <h3 key={index}>
                <Inline text={block.text} />
              </h3>
            ) : (
              <h4 key={index}>
                <Inline text={block.text} />
              </h4>
            );
          case "list": {
            const items = block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Inline text={item} />
              </li>
            ));
            return block.ordered ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
          }
          case "code":
            return (
              <pre key={index}>
                <code>{block.text}</code>
              </pre>
            );
          default:
            return (
              <p key={index}>
                <Inline text={block.text} />
              </p>
            );
        }
      })}
    </>
  );
}
