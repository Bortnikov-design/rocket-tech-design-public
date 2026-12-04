"""Проверяет границы исключения фирменного цвета, а не только успешную палитру."""
import copy
import contextlib
import io
import tokens

base = tokens.load()
with contextlib.redirect_stdout(io.StringIO()) as output:
    tokens.check(base)
assert "бренд-исключений ниже цели" in output.getvalue()
assert "FAIL" not in output.getvalue()
assert tokens.brand_contrast_exception(base, "Light", "bg/slide", "bg/accent")
assert not tokens.brand_contrast_exception(base, "Dark", "text/accent", "bg/slide")
assert not tokens.brand_contrast_exception(base, "Light", "text/primary", "bg/accent")
assert tokens.contrast("#F87528", "#FFFFFF") < 3  # WARN не выдаётся за прохождение цели.

def must_fail(data, message):
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            tokens.check(data)
    except SystemExit as error:
        assert message in str(error), error
    else:
        raise AssertionError("Ожидался отказ проверки")

dirty = copy.deepcopy(base)
dirty["themes"]["Light"]["text/accent"] = "orange/700"
must_fail(dirty, "должен использовать orange/510")
body = copy.deepcopy(base)
body["themes"]["Light"]["text/primary"] = "orange/510"
must_fail(body, "не прошли пары")
missing_reason = copy.deepcopy(base)
missing_reason["brand_contrast_policy"]["reason"] = ""
must_fail(missing_reason, "не прошли пары")
print("Палитра Light и границы бренд-исключения проверены.")
