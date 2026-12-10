"""One command: python -m ml.train_all   (fraud -> credit -> explanation-quality evaluation)"""
from . import evaluate_xai, train_credit, train_fraud

if __name__ == "__main__":
    train_credit.main()
    train_fraud.main()
    evaluate_xai.evaluate("credit")
    evaluate_xai.evaluate("fraud")
