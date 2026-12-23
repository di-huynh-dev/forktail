(() => {
  const el = (id) => document.getElementById(id);
  function enter(target) {
    if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      window.gsap.fromTo(
        target,
        { opacity: 0.55, y: 5 },
        { opacity: 1, y: 0, duration: 0.26, overwrite: true, clearProps: "transform,opacity" },
      );
  }
  function choices(id, labels, select) {
    const group = el(id);
    const buttons = labels.map((label, i) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => {
        buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === b)));
        select(i);
      };
      group.append(b);
      return b;
    });
    buttons[0].click();
  }

  // A single active topic branch. Each node points to its parents by index.
  function initial() {
    return {
      nodes: [
        { lane: 0, parents: [] },
        { lane: 1, parents: [0] },
        { lane: 0, parents: [0] },
        { lane: 1, parents: [1] },
      ],
      main: 2,
      topic: [1, 3],
      base: 0,
      command: "git switch feature",
      message: "Two feature commits and one new commit on main. Try Merge or Rebase.",
    };
  }
  let state = initial();
  const undo = [];
  function add(lane, ...parents) {
    return state.nodes.push({ lane, parents }) - 1;
  }
  function apply(action) {
    if (action === "reset") {
      state = initial();
      undo.length = 0;
    } else if (action === "undo") {
      state = undo.pop();
    } else {
      undo.push(structuredClone(state));
      const s = state,
        topic = s.topic,
        tip = topic?.at(-1) ?? s.base;
      switch (action) {
        case "branch":
          s.topic = [];
          s.base = s.main;
          s.command = "git switch -c feature";
          s.message = "Feature starts at main. Add a commit to move it forward.";
          break;
        case "commit":
          if (topic) topic.push(add(1, tip));
          else s.main = add(0, s.main);
          s.command = 'git commit -m "Update checkout"';
          s.message = "Added a sample commit on " + (topic ? "feature." : "main.");
          break;
        case "rebase":
          s.command = "git rebase main";
          s.base = s.main;
          s.topic = [];
          for (const old of topic) {
            const n = add(1, s.topic.at(-1) ?? s.main);
            s.nodes[n].original = old;
            s.topic.push(n);
          }
          s.message = "Replayed feature commits on main with new IDs. Faded nodes show the previous history.";
          break;
        case "merge":
        case "squash": {
          const squash = action === "squash";
          s.main = squash ? add(0, s.main) : add(0, s.main, tip);
          s.topic = null;
          s.command = squash
            ? 'git switch main && git merge --squash feature && git commit -m "Checkout"'
            : "git switch main && git merge --no-ff feature";
          s.message = squash
            ? "One new commit contains the combined changes. The original feature commits are outside main’s history."
            : "The merge commit has two parents. Both branches’ histories are reachable from main.";
          break;
        }
      }
    }
    draw();
  }
  function draw() {
    const { nodes, main, topic, base, command, message } = state;
    const graph = el("history-plot");
    const tip = topic?.at(-1) ?? base;
    const live = new Set([main, ...(topic ?? [])]);
    for (const n of live) nodes[n].parents.forEach((i) => live.add(i));
    const gap = Math.max(62, Math.min(156, (graph.parentElement.clientWidth - 96) / 3));
    const x = (i) => 36 + i * gap,
      y = (i) => (nodes[i].lane ? 145 : 58);
    let edges = "",
      dots = "";
    nodes.forEach(({ lane, parents, original }, i) => {
      const color = lane ? "#bba2ff" : "#45e6c2",
        alpha = live.has(i) ? 1 : 0.32;
      for (const p of parents) {
        const mid = (x(i) + x(p)) / 2;
        edges +=
          '<path fill="none" stroke="' +
          (lane || nodes[p].lane ? "#bba2ff" : "#45e6c2") +
          '" stroke-width="3" opacity="' +
          alpha +
          '" d="M' +
          x(p) +
          " " +
          y(p) +
          " C" +
          mid +
          " " +
          y(p) +
          " " +
          mid +
          " " +
          y(i) +
          " " +
          x(i) +
          " " +
          y(i) +
          '"/>';
      }
      const ref = i === main ? (topic && tip === i ? "main · feature" : "main") : topic && tip === i ? "feature" : "";
      dots +=
        '<g opacity="' +
        alpha +
        '" transform="translate(' +
        x(i) +
        " " +
        y(i) +
        ')"><circle r="10" fill="#081921" stroke="' +
        color +
        '" stroke-width="3"/><circle r="4" fill="' +
        color +
        '"/><text y="30" fill="#c4d5dc">C' +
        i +
        (original != null ? " ← C" + original : "") +
        '</text><text y="-23" fill="' +
        color +
        '">' +
        ref +
        "</text></g>";
    });
    graph.setAttribute("width", x(nodes.length - 1) + (topic?.length === 0 ? 80 : 56));
    graph.setAttribute(
      "aria-label",
      "Main points to C" + main + (topic ? ", feature points to C" + tip : "") + ". " + message,
    );
    graph.innerHTML = edges + dots;
    graph.parentElement.scrollLeft = graph.parentElement.scrollWidth;
    el("undo").disabled = !undo.length;
    el("branch").disabled = !!topic || nodes.length >= 32;
    el("commit").disabled = nodes.length >= 32;
    el("rebase").disabled = !topic?.length || main === base;
    el("merge").disabled = el("squash").disabled = !topic?.length;
    el("command").textContent = command;
    el("explain").textContent = message + (nodes.length >= 32 ? " Demo limit reached. Reset to start over." : "");
    enter(el("command"));
    const dot = graph.querySelector("g:last-child circle:last-of-type");
    if (dot && window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      window.gsap.from(dot, { attr: { r: 10 }, duration: 0.5 });
  }
  for (const id of ["reset", "undo", "commit", "branch", "merge", "squash", "rebase"]) el(id).onclick = () => apply(id);
  draw();
  new ResizeObserver(() => draw()).observe(el("history-plot").parentElement);

  const repos = [
    {
      name: "storefront",
      versions: ["2.5.0", "2.4.2", "2.4.0"],
      pairs: [
        [
          ["Add express checkout", "checkout.ts", "+ enableExpressCheckout()"],
          ["Show delivery estimates", "cart.ts", "+ showEstimate(cart)"],
          ["Update tax rounding", "tax.ts", "- Math.floor(tax)", "+ Math.round(tax)"],
        ],
        [
          ["Fix cart totals", "totals.ts", "+ total -= discount"],
          ["Retry failed requests", "api.ts", "+ retries = 2"],
        ],
      ],
    },
    {
      name: "payment-api",
      versions: ["1.8.4", "1.8.4", "1.8.2"],
      pairs: [
        [],
        [
          ["Verify callback signature", "callback.ts", "+ verifySignature(request)"],
          ["Reject duplicate events", "events.ts", "+ if (seen(id)) return"],
        ],
      ],
    },
    {
      name: "inventory",
      stagingHotfix: true,
      versions: ["3.2.1", "3.2.0", "3.2.0"],
      pairs: [[["Reserve stock before checkout", "inventory.ts", "+ reserveStock(items)"]], []],
    },
  ];
  let pair = 0,
    repo = repos[0];
  function compareEnv() {
    const [a, b] = repo.pairs;
    const labels = ["dev", "staging", "main"];
    el("route").innerHTML = repo.versions
      .map(
        (v, i) =>
          "<div><strong>" +
          labels[i] +
          "</strong><code>v" +
          v +
          "</code></div>" +
          (i === 2
            ? ""
            : '<button aria-pressed="' +
              (i === pair) +
              '" aria-label="Compare ' +
              labels[i] +
              " to " +
              labels[i + 1] +
              '">' +
              (repo.stagingHotfix && i === 0 ? "Diverged" : [a, b][i].length + " ahead") +
              " →</button>"),
      )
      .join("");
    el("route")
      .querySelectorAll("button")
      .forEach(
        (btn, i) =>
          (btn.onclick = () => {
            pair = i;
            el("route")
              .querySelectorAll("button")
              .forEach((item) => item.setAttribute("aria-pressed", String(item === btn)));
            showChanges();
          }),
      );
    showChanges();
  }
  function showChanges() {
    const changes = repo.pairs[pair];
    el("delta").textContent =
      repo.name +
      " · " +
      (pair ? "staging → main" : "dev → staging") +
      " · " +
      (changes.length ? changes.length + " commit" + (changes.length === 1 ? "" : "s") + " ahead" : "Up to date");
    el("changes").innerHTML =
      changes
        .map(
          ([title, file, ...lines], i) =>
            "<details " +
            (i === 0 ? "open" : "") +
            "><summary>" +
            title +
            "</summary><code>" +
            file +
            "</code>" +
            lines
              .map((line) => '<code class="' + (line.startsWith("+") ? "added" : "removed") + '">' + line + "</code>")
              .join("") +
            "</details>",
        )
        .join("") || "<p>Both branches point to the same sample commit.</p>";
    if (repo.stagingHotfix && pair === 0) {
      el("delta").textContent += " · 1 behind · Diverged";
      el("changes").insertAdjacentHTML(
        "beforeend",
        '<details><summary>Staging only · Fix stock rounding</summary><code>stock.ts</code><code class="added">+ roundStock(quantity)</code></details><p>Both branches have unique commits. Review the staging fix before merging.</p>',
      );
    }
    enter(el("changes"));
  }
  choices(
    "repos",
    repos.map((r) => r.name),
    (i) => {
      repo = repos[i];
      pair = 0;
      compareEnv();
    },
  );

  const clients = [
    [
      "GitKraken",
      "Sync multiple repositories",
      "Workspaces group repositories for batch actions such as fetch and pull.",
      "Group repositories and preview which branches can fast-forward before pulling.",
      "https://help.gitkraken.com/gitkraken-desktop/workspaces/",
      "#hero-showcase-panel",
      "Explore the workspace",
    ],
    [
      "Fork",
      "Prepare a clean commit",
      "Interactive rebase lets you edit, reorder and squash existing commits.",
      "Use line staging to separate unrelated edits before committing.",
      "https://www.git-fork.com/",
      "#features",
      "Explore line staging",
    ],
    [
      "Sourcetree",
      "Prepare a release",
      "Built-in Git-flow actions guide feature, release and hotfix branches.",
      "Build a reusable sequence of Git steps and preview branch promotions before running it.",
      "https://www.sourcetreeapp.com/",
      "#workflows",
      "Try the workflow preview",
    ],
    [
      "GitHub Desktop",
      "Investigate a failing check",
      "View and re-run checks on pull request branches in GitHub Desktop.",
      "Open GitHub Actions or GitLab CI pipelines and inspect the log of the failed job.",
      "https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/viewing-and-re-running-checks-in-github-desktop",
      "#pipelines",
      "Explore pipelines",
    ],
  ];
  choices(
    "clients",
    clients.map((item) => item[0]),
    (i) => {
      const [name, task, other, ours, url, link, cta] = clients[i];
      el("contrast").innerHTML =
        "<h3>" +
        task +
        "</h3><div><article><strong>" +
        name +
        "</strong><p>" +
        other +
        '</p><a href="' +
        url +
        '">Official documentation ↗</a></article><article><strong>Forktail</strong><p>' +
        ours +
        '</p><a href="' +
        link +
        '">' +
        cta +
        " →</a></article></div>";
      enter(el("contrast"));
    },
  );
})();
