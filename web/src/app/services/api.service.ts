import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import type {
  Catalogo,
  RequisicaoAnalise,
  RespostaAnalise,
  Saude,
} from '../models/api.model';

/**
 * Cliente HTTP da API do agente.
 *
 * As URLs sao relativas: em dev o proxy do Angular (proxy.conf.json) encaminha
 * /api e /saude para localhost:3000; em producao o mesmo host serve os dois.
 * Assim nao existe URL de back-end compilada no bundle.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  analisar(corpo: RequisicaoAnalise): Observable<RespostaAnalise> {
    return this.http
      .post<RespostaAnalise>('/api/analise', corpo)
      .pipe(catchError(traduzirErro));
  }

  catalogo(): Observable<Catalogo> {
    return this.http.get<Catalogo>('/api/catalogo').pipe(catchError(traduzirErro));
  }

  saude(): Observable<Saude> {
    return this.http.get<Saude>('/saude').pipe(catchError(traduzirErro));
  }
}

/**
 * A API devolve `{ erro: "..." }` em 4xx/5xx. Extrai essa mensagem para o
 * componente nao ter que conhecer o formato do HttpErrorResponse.
 */
function traduzirErro(erro: HttpErrorResponse) {
  if (erro.status === 0) {
    return throwError(
      () => new Error('Nao foi possivel falar com a API. Ela esta rodando na porta 3000?'),
    );
  }
  const doServidor = (erro.error as { erro?: unknown } | null)?.erro;
  const mensagem =
    typeof doServidor === 'string' ? doServidor : `Falha na requisicao (HTTP ${erro.status}).`;
  return throwError(() => new Error(mensagem));
}
