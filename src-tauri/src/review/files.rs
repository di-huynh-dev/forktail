use serde::Serialize;

const TEST_FOLDERS: [&str; 6] = ["test", "tests", "__tests__", "__mocks__", "e2e", "cypress"];
const GENERATED_FOLDERS: [&str; 6] = ["dist", "build", "vendor", "generated", "__generated__", "node_modules"];
const GENERATED_ENDINGS: [&str; 3] = [".map", ".snap", ".svg"];

fn split(path: &str) -> (Vec<&str>, &str) {
    let mut folders: Vec<&str> = path.split('/').collect();
    let name = folders.pop().unwrap_or_default();
    (folders, name)
}

pub(crate) fn extension(path: &str) -> &str {
    split(path).1.rsplit_once('.').map_or("", |(_, extension)| extension)
}

pub(crate) fn is_test(path: &str) -> bool {
    let (folders, name) = split(path);
    name.contains(".test.") || name.contains(".spec.") || folders.iter().any(|folder| TEST_FOLDERS.contains(folder))
}

pub(crate) fn is_generated(path: &str) -> bool {
    let (folders, name) = split(path);
    name.contains(".min.")
        || GENERATED_ENDINGS.iter().any(|ending| name.ends_with(ending))
        || folders.iter().any(|folder| GENERATED_FOLDERS.contains(folder))
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Held {
    Env,
    Key,
    Lock,
    Binary,
    Generated,
    TooLarge,
    Deleted,
    Unchanged,
    Excluded,
}

const ENV_SAMPLES: [&str; 4] = ["example", "sample", "template", "dist"];
const KEY_NAMES: [&str; 9] =
    ["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", ".npmrc", ".netrc", ".pypirc", ".git-credentials", ".htpasswd"];
const KEY_EXTENSIONS: [&str; 11] =
    ["pem", "key", "p8", "p12", "pfx", "jks", "keystore", "ppk", "kdbx", "asc", "mobileprovision"];
const LOCK_NAMES: [&str; 5] =
    ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "go.sum", "gradle.lockfile"];
const BINARY_EXTENSIONS: [&str; 34] = [
    "pdf", "woff", "woff2", "ttf", "otf", "eot", "mp3", "mp4", "mov", "avi", "webm", "wav", "ogg", "avif", "heic", "tif",
    "tiff", "psd", "zip", "gz", "tgz", "rar", "7z", "jar", "war", "exe", "dll", "so", "dylib", "bin", "wasm", "sqlite",
    "db", "class",
];

pub(crate) fn held_back(path: &str) -> Option<Held> {
    let (_, name) = split(path);
    let end = extension(path).to_ascii_lowercase();
    let env = (name == ".env" || name.starts_with(".env.") || end == "env") && !ENV_SAMPLES.contains(&end.as_str());
    if env {
        Some(Held::Env)
    } else if KEY_NAMES.contains(&name) || KEY_EXTENSIONS.contains(&end.as_str()) {
        Some(Held::Key)
    } else if LOCK_NAMES.contains(&name) || end == "lock" || end == "lockb" {
        Some(Held::Lock)
    } else if is_generated(path) {
        Some(Held::Generated)
    } else if crate::diff::is_image_path(path) || BINARY_EXTENSIONS.contains(&end.as_str()) {
        Some(Held::Binary)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_that_are_never_sent_are_named_with_the_reason() {
        for (held, paths) in [
            (Held::Env, vec![".env", ".env.production", "apps/web/.env.local", "prod.env"]),
            (
                Held::Key,
                vec!["id_rsa", "deploy/id_ed25519", "cert.pem", "server.KEY", "app.p12", "a.keystore", ".npmrc", ".netrc"],
            ),
            (
                Held::Lock,
                vec!["package-lock.json", "web/yarn.lock", "pnpm-lock.yaml", "bun.lockb", "Cargo.lock", "go.sum", "npm-shrinkwrap.json"],
            ),
            (Held::Binary, vec!["logo.png", "docs/a.PDF", "font.woff2", "demo.mp4", "lib.zip"]),
            (Held::Generated, vec!["dist/a.js", "web/build/a.css", "vendor/a.php", "a.min.js", "a.js.map", "a.test.ts.snap", "icon.svg"]),
        ] {
            for path in paths {
                assert_eq!(held_back(path), Some(held), "{path}");
            }
        }
        for path in [
            ".env.example",
            ".env.sample",
            "web/.env.template",
            "src/env.ts",
            "src/key.ts",
            "src/lock.ts",
            "src/builder/a.ts",
            "id_rsa.md",
            "package.json",
        ] {
            assert_eq!(held_back(path), None, "{path}");
        }
    }
}
