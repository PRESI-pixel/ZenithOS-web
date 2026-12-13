# ZenithOS Proxy

Servidor proxy sin dependencias (solo Node.js 18 o superior) para el navegador de ZenithOS.
Descarga la página que pides, quita las cabeceras que impiden mostrarla dentro de otra web y
reescribe enlaces, imágenes, formularios y CSS para que todo siga pasando por el proxy.

## Probarlo en tu ordenador

```
PROXY_TOKEN=pon-aqui-una-clave-larga node server.js
```
(En Windows PowerShell: `$env:PROXY_TOKEN="clave"; node server.js`.)
Abre `http://localhost:8080/?token=pon-aqui-una-clave-larga` y escribe una web.

## Ponerlo en internet (necesario para usarlo desde ZenithOS)

ZenithOS está en https, así que el proxy también debe estar en https. Cualquier alojamiento de Node sirve
(Render, Railway, Fly.io, un VPS...):

1. Sube esta carpeta a un repositorio de GitHub.
2. Crea un servicio web nuevo apuntando al repositorio. Comando de arranque: `npm start`.
3. En las variables de entorno añade `PROXY_TOKEN` con una clave larga y aleatoria.
4. Cuando esté publicado, tendrás una dirección tipo `https://mi-proxy.onrender.com`.

## Conectarlo a ZenithOS

Navegador → botón **Proxy** → marca **Usar proxy** y pega:

```
https://mi-proxy.onrender.com/?token=TU_CLAVE&url={url}
```

## Qué hace para protegerte

- **Token obligatorio** si defines `PROXY_TOKEN`. Sin él, tu proxy sería público y cualquiera lo usaría. No lo compartas.
- **Bloquea redes privadas** (localhost, 192.168.x.x, 10.x.x.x, etc.), también contra DNS rebinding.
- Solo http/https y puertos 80, 443, 8080 y 8443.
- Límite de 600 peticiones por minuto y por IP, y de 10 MB al reescribir páginas.
- No guarda cookies ni registros.

## Límites

- No guarda sesiones (se eliminan las cookies), así que no sirve para iniciar sesión en webs.
- No soporta WebSockets, vídeo con DRM ni webs con protecciones anti-proxy fuertes
  (Google, YouTube, bancos, muchas webs de streaming). Para webs muy complejas existen proyectos
  más completos, como Ultraviolet o Scramjet.
- Las webs que montan sus direcciones con JavaScript muy dinámico pueden fallar parcialmente.

## Uso responsable

Úsalo respetando las normas de tu red, centro o trabajo y las leyes de tu país. Un proxy sin token es un
relé abierto que se puede usar para abusar de otras webs: pon siempre `PROXY_TOKEN`.
