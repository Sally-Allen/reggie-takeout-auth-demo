package com.shiguang.takeout.common;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * 全局异常处理（TASK 01）
 *
 * 作用：把各种异常「翻译」成统一的 Result，Controller 和 Service 里一行 try-catch 都不用写。
 * 每一条处理都对应一个明确的 ResultCode，前端拿到的码永远是可预期的。
 *
 *   异常类型                               → 响应码
 *   BusinessException                     → 它自己带的 ResultCode（4001 / 4002 / 4005 …）
 *   MethodArgumentNotValidException       → 400（@Valid 不通过：空用户名、空密码）
 *   BindException                         → 400（表单绑定校验失败）
 *   MissingServletRequestParameterException → 400（少传了必填参数）
 *   MethodArgumentTypeMismatchException   → 400（参数类型不对，如 id=abc）
 *   HttpMessageNotReadableException       → 400（请求体不是合法 JSON / 是空的）
 *   DuplicateKeyException                 → 4003（数据库唯一索引冲突，并发注册兜底）
 *   Exception                             → 500（兜底，绝不把堆栈抛给前端）
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    /** ① 业务异常：码和文案都在抛出时定好了，这里只负责搬进 Result */
    @ExceptionHandler(BusinessException.class)
    public Result<Void> handleBusiness(BusinessException e) {
        log.warn("业务异常 [{}] {}", e.getResultCode().getCode(), e.getMessage());
        return Result.error(e.getResultCode(), e.getMessage());
    }

    /**
     * ② 参数校验失败 → 400
     *
     * @RequestBody @Valid 触发的是 MethodArgumentNotValidException，
     * 表单/查询参数绑定触发的是 BindException，两者都取第一条字段错误。
     * 「用户名传空」这一类就走到这里，返回 code=400 + 「请输入账号」。
     */
    @ExceptionHandler({MethodArgumentNotValidException.class, BindException.class})
    public Result<Void> handleValid(Exception e) {
        FieldError fieldError = null;
        if (e instanceof MethodArgumentNotValidException ex) {
            fieldError = ex.getBindingResult().getFieldError();
        } else if (e instanceof BindException ex) {
            fieldError = ex.getFieldError();
        }
        String msg = fieldError != null ? fieldError.getDefaultMessage() : ResultCode.PARAM_ERROR.getMsg();
        log.warn("参数校验失败: {}", msg);
        return Result.error(ResultCode.PARAM_ERROR, msg);
    }

    /** ③ 请求本身就不合法 → 400（少参数、类型不对、JSON 解析不了） */
    @ExceptionHandler({
            MissingServletRequestParameterException.class,
            MethodArgumentTypeMismatchException.class,
            HttpMessageNotReadableException.class
    })
    public Result<Void> handleBadRequest(Exception e) {
        log.warn("请求参数不合法: {}", e.getClass().getSimpleName());
        String msg = "请求参数不合法，请检查后重试";
        if (e instanceof MissingServletRequestParameterException ex) {
            msg = "缺少必填参数：" + ex.getParameterName();
        }
        return Result.error(ResultCode.PARAM_ERROR, msg);
    }

    /** ④ 唯一索引冲突 → 4003：并发注册同一账号时，第二条 insert 会走到这里 */
    @ExceptionHandler(DuplicateKeyException.class)
    public Result<Void> handleDuplicate(DuplicateKeyException e) {
        log.warn("唯一约束冲突: {}", e.getMessage());
        return Result.error(ResultCode.ACCOUNT_EXISTS, "该账号已存在，请直接登录");
    }

    /** ⑤ 兜底 → 500：任何没预料到的异常，日志留全量堆栈，响应只给一句人话 */
    @ExceptionHandler(Exception.class)
    public Result<Void> handleOther(Exception e) {
        log.error("系统异常", e);
        return Result.error(ResultCode.SERVER_ERROR, "服务器开小差了，请稍后重试");
    }
}
