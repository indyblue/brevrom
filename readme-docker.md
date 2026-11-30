to start docker
```sh
docker build -t brevrom .

docker run --name brevrom -d --replace \
 --userns=keep-id:uid=82,gid=82 --user 0:0 \
  -v /home/user/www:/var/www/html \
  -p 127.0.0.1:9000:9000 -p 127.0.0.1:9003:9003 brevrom
```

tested/working with podman

See [UPGRADE.md](UPGRADE.md) before changing the PHP version.
