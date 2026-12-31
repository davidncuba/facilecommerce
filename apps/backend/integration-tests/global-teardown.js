module.exports = async () => {
  await globalThis.__FAKE_SES__?.stop()
}
