import { spawn, spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const script = join(__dirname, "../lib/user-data/facile-deploy.sh")
const registry = "887970540108.dkr.ecr.us-east-1.amazonaws.com"
const sha = (digit: number) => String(digit).repeat(40)

let dir: string
let env: NodeJS.ProcessEnv

const path = (...parts: string[]) => join(dir, ...parts)
const calls = () => readFileSync(path("calls"), "utf8")
const releases = () => readdirSync(path("root/releases")).sort()

const fake = (name: string, body: string) => {
  writeFileSync(path("bin", name), `#!/usr/bin/env bash\n${body}\n`)
  chmodSync(path("bin", name), 0o755)
}

// Uma release antiga, mais velha quanto maior a idade.
const oldRelease = (name: string, age: number) => {
  mkdirSync(path("root/releases", name), { recursive: true })
  const time = new Date(Date.now() - age * 3_600_000)
  utimesSync(path("root/releases", name), time, time)
}

const run = (...args: string[]) =>
  spawnSync("bash", [script, ...args], { env, encoding: "utf8" })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "facile-deploy-"))
  for (const sub of ["bin", "etc", "root/releases"]) {
    mkdirSync(path(sub), { recursive: true })
  }
  writeFileSync(path("calls"), "")
  writeFileSync(path("etc/host.env"), "DB_HOST=db.example.internal\n")
  fake("aws", `echo "aws $*" >> "${dir}/calls"; echo senha-do-ecr`)
  // O `docker cp` falso entrega um deploy.sh que grava o que recebeu.
  fake(
    "docker",
    `echo "docker $*" >> "${dir}/calls"
case "$1" in
  login) cat > /dev/null ;;
  create) echo container-1 ;;
  cp) cp "${dir}/deploy.sh" "\${3%/}/deploy.sh" ;;
esac`
  )
  writeFileSync(
    path("deploy.sh"),
    `echo "deploy $* $AWS_REGION $SSM_PREFIX $DB_SECRET_ID $DB_HOST $ORIGIN_SECRET_PARAM" >> "${dir}/calls"
[ ! -e "${dir}/falhar" ] || exit 7
ln -sfn "$FACILE_ROOT/releases/$1" "$FACILE_ROOT/current"
`
  )
  env = {
    PATH: `${path("bin")}:${process.env.PATH}`,
    FACILE_ROOT: path("root"),
    FACILE_ETC: path("etc"),
    FACILE_LOCK: path("lock"),
    HOME: dir,
  }
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe("facile-deploy", () => {
  it("puxa a imagem, extrai a release e chama o deploy.sh", () => {
    const result = run(sha(1))

    expect(result.status, result.stderr).toBe(0)
    const image = `${registry}/facilecommerce/backend:${sha(1)}`
    expect(calls().trim().split("\n")).toEqual(
      expect.arrayContaining([
        "aws ecr get-login-password --region us-east-1",
        `docker login --username AWS --password-stdin ${registry}`,
        `docker pull ${image}`,
        `docker create ${image}`,
        `docker cp container-1:/opt/facile-host/. ${path("root/releases", sha(1))}/`,
        `deploy ${sha(1)} ${image} us-east-1 /facilecommerce/yespack/ facilecommerce/rds-master db.example.internal /facilecommerce/edge/origin-auth-secret`,
        "docker rm -f container-1",
      ])
    )
    expect(result.stdout + result.stderr).not.toContain("senha-do-ecr")
  })

  it("recusa um SHA que não tem 40 caracteres hexadecimais", () => {
    for (const value of ["", "abc", "../".repeat(13) + "x", "A".repeat(40)]) {
      expect(run(value).status).not.toBe(0)
    }
    expect(calls()).toBe("")
  })

  it("não roda enquanto outro deploy segura a trava", async () => {
    const holder = spawn(
      "flock",
      [path("lock"), "bash", "-c", "echo ok; exec sleep 30"],
      { detached: true }
    )
    try {
      await new Promise((resolve) => holder.stdout.once("data", resolve))

      const result = run(sha(1))

      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain("outro deploy em andamento")
      expect(calls()).toBe("")
    } finally {
      process.kill(-holder.pid!)
    }
  })

  it("mantém as 5 releases mais novas e apaga as imagens das outras", () => {
    for (let digit = 2; digit <= 8; digit++) oldRelease(sha(digit), digit)

    expect(run(sha(1)).status).toBe(0)

    expect(releases()).toEqual([1, 2, 3, 4, 5].map(sha))
    for (const digit of [6, 7, 8]) {
      expect(calls()).toContain(
        `docker rmi ${registry}/facilecommerce/backend:${sha(digit)}`
      )
    }
    expect(calls()).not.toContain(`docker rmi ${registry}/facilecommerce/backend:${sha(5)}`)
  })

  it("nunca apaga a release apontada por current", () => {
    for (let digit = 2; digit <= 8; digit++) oldRelease(sha(digit), digit)
    symlinkSync(path("root/releases", sha(8)), path("root/current"))
    // Um deploy que não muda o current.
    writeFileSync(path("deploy.sh"), "exit 0\n")

    expect(run(sha(1)).status).toBe(0)

    expect(releases()).toEqual([1, 2, 3, 4, 5, 8].map(sha))
  })

  it("repassa a falha do deploy.sh e não apaga nada", () => {
    for (let digit = 2; digit <= 8; digit++) oldRelease(sha(digit), digit)
    writeFileSync(path("falhar"), "")

    expect(run(sha(1)).status).toBe(7)

    expect(releases()).toHaveLength(8)
    expect(existsSync(path("root/current"))).toBe(false)
    expect(calls()).toContain("docker rm -f container-1")
  })
})
