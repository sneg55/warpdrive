{{- define "warpdrive.namespace" -}}
{{ .Release.Namespace }}
{{- end }}

{{- define "warpdrive.image" -}}
{{ .Values.image.repository }}:{{ .Values.image.tag }}
{{- end }}

{{- define "warpdrive.postgresSecret" -}}
{{ .Values.postgres.cluster }}-app
{{- end }}

{{- define "warpdrive.postgresEnv" -}}
- name: POSTGRES_DB
  valueFrom:
    secretKeyRef:
      key: dbname
      name: {{ include "warpdrive.postgresSecret" . }}
- name: POSTGRES_HOST
  valueFrom:
    secretKeyRef:
      key: host
      name: {{ include "warpdrive.postgresSecret" . }}
- name: POSTGRES_PASSWORD
  valueFrom:
    secretKeyRef:
      key: password
      name: {{ include "warpdrive.postgresSecret" . }}
- name: POSTGRES_PORT
  valueFrom:
    secretKeyRef:
      key: port
      name: {{ include "warpdrive.postgresSecret" . }}
- name: POSTGRES_USER
  valueFrom:
    secretKeyRef:
      key: user
      name: {{ include "warpdrive.postgresSecret" . }}
- name: DATABASE_URL
  value: postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@$(POSTGRES_HOST):$(POSTGRES_PORT)/$(POSTGRES_DB)
{{- end }}

{{- define "warpdrive.envFrom" -}}
- configMapRef:
    name: warpdrive
- configMapRef:
    name: s3
- secretRef:
    name: application
{{- end }}

{{- define "warpdrive.envVars" -}}
{{- range $key, $value := .Values.env }}
- name: {{ $key }}
  value: {{ $value | quote }}
{{- end }}
{{- range $key, $value := .Values.s3 }}
- name: {{ $key }}
  value: {{ $value | quote }}
{{- end }}
{{- end }}

{{- define "warpdrive.dbInitContainers" -}}
- name: wait-for-db
  image: ghcr.io/cloudnative-pg/postgresql:18.6-system-trixie
  command:
    - sh
    - -c
    - |
      i=0
      until pg_isready -q -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -d "$POSTGRES_DB" -U "$POSTGRES_USER" -t 2; do
        i=$((i+1))
        if [ "$i" -ge 150 ]; then exit 1; fi
        echo "waiting for postgres" >&2
        sleep 2
      done
  env:
    {{- include "warpdrive.postgresEnv" . | nindent 4 }}
  securityContext:
    runAsUser: 1000
    runAsNonRoot: true
    {{- include "warpdrive.hardening" . | nindent 4 }}
- name: migrate
  image: {{ include "warpdrive.image" . }}
  command:
    - node
    - dist/migrate.mjs
  env:
    {{- include "warpdrive.postgresEnv" . | nindent 4 }}
  envFrom:
    {{- include "warpdrive.envFrom" . | nindent 4 }}
  resources:
    requests:
      cpu: 100m
      memory: 256Mi
    limits:
      cpu: 500m
      memory: 512Mi
  securityContext:
    runAsUser: 1000
    runAsNonRoot: true
    {{- include "warpdrive.hardening" . | nindent 4 }}
{{- end }}

{{- define "warpdrive.hardening" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop:
    - ALL
privileged: false
{{- end }}
