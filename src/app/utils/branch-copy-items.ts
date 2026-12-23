import type { CheckoutCommand } from "@/pages/branches/utils/checkout-command";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function branchCopyItems({
  name,
  command,
  t,
  copy,
}: {
  name: string;
  command: CheckoutCommand | null;
  t: Translate;
  copy: (text: string, done: string) => void;
}) {
  const reference = {
    id: "copy-reference",
    text: t("sidebar.copyReferenceName"),
    action: () => copy(name, t("sidebar.referenceCopied")),
  };
  if (!command) return [reference];
  if ("taken" in command)
    return [
      reference,
      { id: "copy-checkout", text: t("sidebar.checkoutCommandTaken", { name: command.taken }), enabled: false },
    ];
  const run = (text: string) => () => copy(text, t("sidebar.commandCopied"));
  if ("plain" in command)
    return [
      reference,
      {
        id: "copy-checkout",
        text: t("sidebar.copyCheckoutCommand", { command: command.plain }),
        action: run(command.plain),
      },
    ];
  return [
    reference,
    {
      id: "copy-checkout",
      text: t("sidebar.copyCheckoutCommandFor"),
      items: [
        {
          id: "copy-checkout-posix",
          text: t("sidebar.shellCommand", { shell: "bash / zsh / fish", command: command.posix }),
          action: run(command.posix),
        },
        ...(command.powershell
          ? [
              {
                id: "copy-checkout-powershell",
                text: t("sidebar.shellCommand", { shell: "PowerShell", command: command.powershell }),
                action: run(command.powershell),
              },
            ]
          : []),
      ],
    },
  ];
}
