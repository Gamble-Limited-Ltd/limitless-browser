# HTTP/3 bridge for the VPS relay (EN-7). Static Go binary, no shell.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /h3bridge .
FROM scratch
COPY --from=build /h3bridge /h3bridge
ENTRYPOINT ["/h3bridge"]
