// O SES falso sobe uma vez para a suíte http inteira: todo pedido criado pelos
// specs dispara os e-mails, e sem um servidor em SES_ENDPOINT cada um viraria
// falha gravada no pedido. Os specs o controlam pelo `fakeSes` (helpers).
const { FakeSesServer } = require("./helpers/fake-ses")

module.exports = async () => {
  const server = new FakeSesServer()
  await server.start()
  globalThis.__FAKE_SES__ = server
}
