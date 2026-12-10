# Browser security workshop: install and test before arriving

Published on 11 November 2026: **`dpodgurskiy/ptk-playground:1.1.0`** on [Docker Hub](https://hub.docker.com/r/dpodgurskiy/ptk-playground).
The release supports normal internet-enabled operation. Offline/network-resilience
validation is outside this release scope.

The initial1.1.0 release supports **linux/amd64 only (Intel/AMD)**. ARM64
support is planned for a later release after native qualification.

## Install beforehand

1. Install and start [Docker](https://docs.docker.com/get-started/get-docker/). On Windows, use Linux containers.
2. Have **Edge, Chrome or Firefox** with the **Full, interactive OWASP PTK** extension installed:
   [Edge](https://microsoftedge.microsoft.com/addons/detail/penetration-testing-kit/knjnghhnhcpcglfdjppffbpfndeebkdm) · [Chrome](https://chromewebstore.google.com/detail/penetration-testing-kit/ojkchikaholjmcnefhjlbohackpeeknd) · [Firefox](https://addons.mozilla.org/en-US/firefox/addon/owasp-penetration-testing-kit/).
   The main workshop uses the interactive extension. Store links are installation routes;
   exact native demo qualification remains tied to the separately recorded artifact/browser.
3. Download both workshop applications before arriving:

~~~sh
docker pull bkimminich/juice-shop
docker pull dpodgurskiy/ptk-playground:1.1.0
~~~

Images: [OWASP Juice Shop](https://hub.docker.com/r/bkimminich/juice-shop) and [OWASP PTK Playground](https://hub.docker.com/r/dpodgurskiy/ptk-playground).
The Juice Shop command follows the upstream default tag. Pin the demonstrated Juice Shop
version separately when its DAST rehearsal is finalized; no new qualification is inferred.

4. **Optional: PTK Agent** is planned for the closing automation demo. Attendees who want
to follow along can prepare Node.js/npm and follow the [official Agent installation guide](https://github.com/ptklabs/ptk-agent#install)
for the [`pentestkit` npm package](https://www.npmjs.com/package/pentestkit). Agent installation is not required for
the main hands-on workshop. Its automation runtime is separate from the Full extension.

5. If supplied by the organizer, obtain compose.attendee.yaml, the release card and checksums.
The container applications require no Node.js/npm, source checkout or local image build.
Node.js/npm is needed only for the optional PTK Agent route.

Do not disable signature checks or normal browser security to install a local
test XPI. If the workshop-qualified build is not available through a supported
installation route, ask the organizer before the session.

Check Docker is ready:

~~~text
docker version
docker compose version
docker info --format '{{.OSType}}/{{.Architecture}}'
~~~

The engine must report Linux on an Intel/AMD64 machine. Check the architecture
against the final release card before downloading. Apple Silicon/ARM64 is outside
the initial1.1.0 supported platform scope.

## Download while online

The public image is `dpodgurskiy/ptk-playground:1.1.0`.
The immutable release reference is:

~~~text
dpodgurskiy/ptk-playground@sha256:9377200cead030d571e6f0637202dbd88a5f0e14f7cf86c2127bf524ce61ab6c
~~~

The published index contains only linux/amd64. Its exact configuration matches
the previously tested candidate. Anonymous manifest/configuration access and
access to every image layer were verified; a fresh complete Docker pull has
not yet been witnessed.

On macOS/Linux, set the supplied reference in the same shell:

~~~sh
export PTK_PLAYGROUND_IMAGE='dpodgurskiy/ptk-playground:1.1.0'
docker pull "$PTK_PLAYGROUND_IMAGE"
docker image inspect "$PTK_PLAYGROUND_IMAGE" --format '{{.Id}} {{.Os}}/{{.Architecture}} {{json .RepoDigests}}'
~~~

On Windows PowerShell:

~~~powershell
$env:PTK_PLAYGROUND_IMAGE = 'dpodgurskiy/ptk-playground:1.1.0'
docker pull $env:PTK_PLAYGROUND_IMAGE
if ($LASTEXITCODE -ne 0) { throw 'Image download failed' }
docker image inspect $env:PTK_PLAYGROUND_IMAGE --format '{{.Id}} {{.Os}}/{{.Architecture}} {{json .RepoDigests}}'
if ($LASTEXITCODE -ne 0) { throw 'Image inspection failed' }
~~~

Compare the registry digest and platform with the release card.
A tag alone is not an immutable identity. No registry account or login should be
needed for the public workshop image; report an unexpected login requirement.

## Start directly with Docker

After the image download completes, start the local workshop application:

~~~sh
docker run -d --name ptk-playground \
  --pull=never --init --read-only \
  --tmpfs /tmp:rw,size=16m,mode=1777 \
  --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:3080:3080 -p 127.0.0.1:3443:3443 \
  dpodgurskiy/ptk-playground:1.1.0
~~~

Check readiness with `docker ps --filter name=ptk-playground`, then open
[Playground](http://localhost:3080/) or the
[workshop path](http://localhost:3080/play/?playlist=browser-security-workshop).

Ports3080/3443 must be free. Linux installations may require `sudo` before
Docker commands. Stop and remove only this workshop container with
`docker stop ptk-playground` followed by `docker rm ptk-playground`.

## Start with the supplied Compose file

Run from the folder containing `compose.attendee.yaml`, after setting
`PTK_PLAYGROUND_IMAGE` as above:

~~~text
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml up -d --wait --wait-timeout 90
~~~

The Compose file never builds or pulls. A missing image fails locally instead
of trying to use venue internet. It publishes only host loopback ports3080/3443
and uses a non-root process, read-only root filesystem, temporary certificate
storage, all capabilities dropped and no-new-privileges.

Open:

- [Workshop path](http://localhost:3080/play/?playlist=browser-security-workshop).
- [Controlled second-origin Widget sender](http://127.0.0.1:3080/labs/support-widget/).
- [Local HTTPS listener](https://localhost:3443/) when needed by an exercise.

Keep the `localhost` and `127.0.0.1` origins distinct, and keep ports3080/3443
unchanged. The Widget exercise relies on that origin contrast. The HTTPS
certificate is generated locally and is self-signed; a browser warning is
expected for that local listener. The main workshop path uses HTTP.

The90second startup limit is a rehearsal budget. Open the workshop path and
try its visible exercises on your machine before the workshop.

If startup fails, collect diagnostics and stop before retrying:

~~~text
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml ps --all
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml logs --no-color
~~~

A Started message is not healthy readiness. Do not change privileges, mount
the Docker socket, add host devices or expose these deliberate-vulnerability
fixtures on a public network to make a run succeed.

The workshop and lab pages bundle their required scripts and styles locally.
External documentation links need internet access. Browser API support and
permissions remain separate requirements; Static labels describe hosting
requirements, not universal browser API compatibility.

## Reset, repeat and stop

Use synthetic lab identities and data. Server sessions/messages/orders are
in memory; restarting the container clears them. A server restart does not
clear browser localStorage or campaign progress.

- **Saved Workspace:** use its **Clear and return** or **Reset saved state**
  controls on both variants, or start fresh browser contexts.
- **Widget and Analytics:** reload the target and begin a fresh independent
  PTK scan. Opening a Widget is separate from sending its prepared message.
- **Stored XSS:** stop the prior scan, restart the fixture server for a fresh
  seed if needed, then use separate Alice author and Bob viewer profiles.
- **Campaign Reset mission:** clears progress, not server or browser target data.

To restart, keep the image variable set:

~~~text
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml restart
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml up -d --wait --wait-timeout 90
~~~

The second command waits for healthy readiness. Repeat the exercise only after
the server is healthy and the intended browser state has been cleared.

Stop and remove the workshop container:

~~~text
docker compose --project-name ptk-playground-workshop -f compose.attendee.yaml down
~~~

Use the same shell/image variable and project name for start and stop. No
persistent data volume is created, and no volume-removal command is needed.

## Release scope

The initial release is AMD64-only. Browser/interactive PTK installation is
separate from the fixture image. ARM64 qualification and optional source-free
archive/checker compatibility remain future work. No physical-disconnection or
controlled-isolation result is claimed for this release.
